"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { streamAtlasChat, AtlasStreamError } from "@/lib/atlas/sse-client";
import {
  createConversationId,
  extractTextFromContentBlocks,
  type AtlasMessageItem,
  type AtlasToolCallState,
  type AtlasUsage,
} from "@/lib/atlas/types";

export interface UseAtlasStreamOptions {
  route?: string;
  enabled?: boolean;
}

export function useAtlasStream(opts: UseAtlasStreamOptions = {}) {
  const { route = "/publish/autopilot", enabled = true } = opts;

  const [conversationId, setConversationId] = useState<string>(() =>
    createConversationId(),
  );
  const [hasServerConversation, setHasServerConversation] = useState(false);
  const [messages, setMessages] = useState<AtlasMessageItem[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUsage, setLastUsage] = useState<AtlasUsage | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const utils = trpc.useUtils();

  const conversationsQuery = trpc.atlas.listConversations.useQuery(
    { limit: 20, archived: false },
    { enabled, staleTime: 30_000 },
  );

  const usageQuery = trpc.atlas.todayUsage.useQuery(undefined, {
    enabled,
    staleTime: 30_000,
  });

  const messagesQuery = trpc.atlas.listMessages.useQuery(
    { conversationId, limit: 50 },
    {
      enabled: enabled && hasServerConversation,
      retry: false,
    },
  );

  useEffect(() => {
    if (!hasServerConversation || !messagesQuery.data?.items || isStreaming) {
      return;
    }
    const hydrated: AtlasMessageItem[] = messagesQuery.data.items.map((m) => {
      const extracted = extractTextFromContentBlocks(m.content);
      return {
        id: m.id,
        role: m.role === "user" ? "user" : "assistant",
        text: extracted.text,
        toolCalls: extracted.toolCalls.length > 0 ? extracted.toolCalls : undefined,
        usage: (m.usage as AtlasUsage | null) ?? null,
        createdAt:
          typeof m.createdAt === "string"
            ? m.createdAt
            : new Date(m.createdAt).toISOString(),
      };
    });
    setMessages(hydrated);
  }, [hasServerConversation, messagesQuery.data, isStreaming]);

  const deleteMutation = trpc.atlas.deleteConversation.useMutation({
    onSuccess: (_data, vars) => {
      void utils.atlas.listConversations.invalidate();
      if (vars.conversationId === conversationId) {
        setHasServerConversation(false);
        setConversationId(createConversationId());
        setMessages([]);
        setError(null);
      }
    },
  });

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
    setMessages((prev) =>
      prev.map((m) =>
        m.streaming
          ? {
              ...m,
              streaming: false,
              toolCalls: m.toolCalls?.map((tc) =>
                tc.status === "running" ? { ...tc, status: "done" } : tc,
              ),
            }
          : m,
      ),
    );
  }, []);

  const startNewConversation = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
    setHasServerConversation(false);
    setConversationId(createConversationId());
    setMessages([]);
    setError(null);
    setLastUsage(null);
  }, []);

  const selectConversation = useCallback((id: string) => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
    setError(null);
    setConversationId(id);
    setHasServerConversation(true);
  }, []);

  const deleteConversation = useCallback(
    async (id: string) => {
      await deleteMutation.mutateAsync({ conversationId: id });
    },
    [deleteMutation],
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isStreaming) return;

      setError(null);
      const userTempId = `user_${Date.now().toString(36)}`;
      const assistantTempId = `assistant_${Date.now().toString(36)}`;
      const nowIso = new Date().toISOString();

      setMessages((prev) => [
        ...prev,
        {
          id: userTempId,
          role: "user",
          text,
          createdAt: nowIso,
        },
        {
          id: assistantTempId,
          role: "assistant",
          text: "",
          toolCalls: [],
          createdAt: nowIso,
          streaming: true,
        },
      ]);

      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);
      let activeAssistantId = assistantTempId;

      try {
        await streamAtlasChat({
          conversationId,
          message: text,
          context: { route },
          signal: controller.signal,
          onEvent: (evt) => {
            if (evt.type === "meta") {
              const newAssistantId = evt.data.assistantMessageId;
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id === userTempId) {
                    return { ...m, id: evt.data.userMessageId };
                  }
                  if (m.id === activeAssistantId) {
                    return { ...m, id: newAssistantId };
                  }
                  return m;
                }),
              );
              activeAssistantId = newAssistantId;
            } else if (evt.type === "text_delta") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === activeAssistantId
                    ? { ...m, text: m.text + evt.data.delta }
                    : m,
                ),
              );
            } else if (evt.type === "tool_use_start") {
              const nextTool: AtlasToolCallState = {
                id: evt.data.id,
                name: evt.data.name,
                args: evt.data.args,
                status: "running",
              };
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === activeAssistantId
                    ? { ...m, toolCalls: [...(m.toolCalls ?? []), nextTool] }
                    : m,
                ),
              );
            } else if (evt.type === "tool_use_end") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === activeAssistantId
                    ? {
                        ...m,
                        toolCalls: (m.toolCalls ?? []).map((tc) =>
                          tc.id === evt.data.id
                            ? {
                                ...tc,
                                status: evt.data.ok ? "done" : "error",
                                durationMs: evt.data.durationMs,
                                error: evt.data.error,
                              }
                            : tc,
                        ),
                      }
                    : m,
                ),
              );
            } else if (evt.type === "usage") {
              setLastUsage(evt.data);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === activeAssistantId ? { ...m, usage: evt.data } : m,
                ),
              );
            } else if (evt.type === "error") {
              setError(evt.data.message);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === activeAssistantId
                    ? { ...m, error: evt.data.message, streaming: false }
                    : m,
                ),
              );
            } else if (evt.type === "done") {
              setLastUsage(evt.data.totalUsage);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === activeAssistantId
                    ? { ...m, usage: evt.data.totalUsage, streaming: false }
                    : m,
                ),
              );
            }
          },
        });

        setMessages((prev) =>
          prev.map((m) =>
            m.id === activeAssistantId ? { ...m, streaming: false } : m,
          ),
        );
        void utils.atlas.listConversations.invalidate();
        void utils.atlas.todayUsage.invalidate();
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") {
          return;
        }
        const msg =
          err instanceof AtlasStreamError
            ? err.message
            : err instanceof Error
              ? err.message
              : "Failed to reach Atlas.";
        setError(msg);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === activeAssistantId
              ? { ...m, error: msg, streaming: false }
              : m,
          ),
        );
      } finally {
        abortRef.current = null;
        setIsStreaming(false);
      }
    },
    [conversationId, isStreaming, route, utils],
  );

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  return {
    conversationId,
    messages,
    isStreaming,
    error,
    lastUsage,
    conversations: conversationsQuery.data?.items ?? [],
    isLoadingConversations: conversationsQuery.isLoading,
    isLoadingMessages: hasServerConversation && messagesQuery.isLoading,
    todayUsage: usageQuery.data ?? { inputTokens: 0, outputTokens: 0, cacheReads: 0 },
    sendMessage,
    stopStreaming,
    startNewConversation,
    selectConversation,
    deleteConversation,
  };
}
