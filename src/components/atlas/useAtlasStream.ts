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
  const hydratedConvIdRef = useRef<string | null>(null);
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
    if (
      !hasServerConversation ||
      !messagesQuery.data?.items ||
      messagesQuery.data.conversation?.id !== conversationId ||
      hydratedConvIdRef.current === conversationId ||
      isStreaming
    ) {
      return;
    }
    hydratedConvIdRef.current = conversationId;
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
  }, [hasServerConversation, messagesQuery.data, conversationId, isStreaming]);

  const deleteMutation = trpc.atlas.deleteConversation.useMutation({
    onSuccess: (_data, vars) => {
      void utils.atlas.listConversations.invalidate();
      if (vars.conversationId === conversationId) {
        abortRef.current?.abort();
        abortRef.current = null;
        hydratedConvIdRef.current = null;
        setIsStreaming(false);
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
    hydratedConvIdRef.current = null;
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
    hydratedConvIdRef.current = null;
    setIsStreaming(false);
    setMessages([]);
    setError(null);
    setConversationId(id);
    setHasServerConversation(true);
  }, []);

  const deleteConversation = useCallback(
    async (id: string) => {
      try {
        await deleteMutation.mutateAsync({ conversationId: id });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to delete conversation.";
        setError(msg);
      }
    },
    [deleteMutation],
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isStreaming || abortRef.current) return;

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
            if (controller.signal.aborted) return;
            if (evt.type === "meta") {
              // Snapshot prevAssistantId before mutating so React 19 batched
              // updaters match the right bubble when meta + text_delta arrive together.
              const prevAssistantId = activeAssistantId;
              const newAssistantId = evt.data.assistantMessageId;
              const newUserId = evt.data.userMessageId;
              activeAssistantId = newAssistantId;
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id === userTempId) {
                    return { ...m, id: newUserId };
                  }
                  if (m.id === prevAssistantId) {
                    return { ...m, id: newAssistantId };
                  }
                  return m;
                }),
              );
            } else if (evt.type === "text_delta") {
              const targetId = activeAssistantId;
              const delta = evt.data.delta;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === targetId
                    ? { ...m, text: m.text + delta }
                    : m,
                ),
              );
            } else if (evt.type === "tool_use_start") {
              const targetId = activeAssistantId;
              const nextTool: AtlasToolCallState = {
                id: evt.data.id,
                name: evt.data.name,
                args: evt.data.args,
                status: "running",
              };
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === targetId
                    ? { ...m, toolCalls: [...(m.toolCalls ?? []), nextTool] }
                    : m,
                ),
              );
            } else if (evt.type === "tool_use_end") {
              const targetId = activeAssistantId;
              const toolEnd = evt.data;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === targetId
                    ? {
                        ...m,
                        toolCalls: (m.toolCalls ?? []).map((tc) =>
                          tc.id === toolEnd.id
                            ? {
                                ...tc,
                                status: toolEnd.ok ? "done" : "error",
                                durationMs: toolEnd.durationMs,
                                error: toolEnd.error,
                              }
                            : tc,
                        ),
                      }
                    : m,
                ),
              );
            } else if (evt.type === "usage") {
              const targetId = activeAssistantId;
              const usage = evt.data;
              setLastUsage(usage);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === targetId ? { ...m, usage } : m,
                ),
              );
            } else if (evt.type === "error") {
              const targetId = activeAssistantId;
              const errMsg = evt.data.message;
              setError(errMsg);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === targetId
                    ? { ...m, error: errMsg, streaming: false }
                    : m,
                ),
              );
            } else if (evt.type === "done") {
              const targetId = activeAssistantId;
              const totalUsage = evt.data.totalUsage;
              setLastUsage(totalUsage);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === targetId
                    ? { ...m, usage: totalUsage, streaming: false }
                    : m,
                ),
              );
            }
          },
        });

        if (controller.signal.aborted) return;
        hydratedConvIdRef.current = conversationId;
        const finalTargetId = activeAssistantId;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === finalTargetId ? { ...m, streaming: false } : m,
          ),
        );
        void utils.atlas.listConversations.invalidate();
        void utils.atlas.todayUsage.invalidate();
        void utils.atlas.listMessages?.invalidate({ conversationId });
      } catch (err) {
        if (controller.signal.aborted || (err as { name?: string })?.name === "AbortError") {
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
        if (abortRef.current === controller) {
          abortRef.current = null;
          setIsStreaming(false);
        }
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
