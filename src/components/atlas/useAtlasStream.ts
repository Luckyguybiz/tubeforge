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

/** Update a single message by id with an O(1) fast path when it is the tail item. */
function updateMessageById(
  prev: AtlasMessageItem[],
  targetId: string,
  updater: (m: AtlasMessageItem) => AtlasMessageItem,
): AtlasMessageItem[] {
  const len = prev.length;
  if (len > 0 && prev[len - 1]!.id === targetId) {
    const next = prev.slice();
    next[len - 1] = updater(prev[len - 1]!);
    return next;
  }
  let changed = false;
  const next = prev.map((m) => {
    if (m.id !== targetId) return m;
    changed = true;
    return updater(m);
  });
  return changed ? next : prev;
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
  const lastHydratedDataRef = useRef<unknown>(null);
  // Controls pending rAF text_delta coalescing so stop/switch/unmount never leak frames.
  const pendingDeltaCtrlRef = useRef<{ flush: () => void; cancel: () => void } | null>(null);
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
    const data = messagesQuery.data;
    if (
      !hasServerConversation ||
      !data?.items ||
      data.conversation?.id !== conversationId ||
      lastHydratedDataRef.current === data ||
      isStreaming
    ) {
      return;
    }
    lastHydratedDataRef.current = data;
    const hydrated: AtlasMessageItem[] = data.items.map((m) => {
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
        pendingDeltaCtrlRef.current?.cancel();
        pendingDeltaCtrlRef.current = null;
        abortRef.current?.abort();
        abortRef.current = null;
        lastHydratedDataRef.current = null;
        setIsStreaming(false);
        setHasServerConversation(false);
        setConversationId(createConversationId());
        setMessages([]);
        setError(null);
      }
    },
  });

  const stopStreaming = useCallback(() => {
    // Preserve any text tokens already received in the current animation frame.
    pendingDeltaCtrlRef.current?.flush();
    pendingDeltaCtrlRef.current = null;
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
    pendingDeltaCtrlRef.current?.cancel();
    pendingDeltaCtrlRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;
    lastHydratedDataRef.current = null;
    setIsStreaming(false);
    setHasServerConversation(false);
    setConversationId(createConversationId());
    setMessages([]);
    setError(null);
    setLastUsage(null);
  }, []);

  const selectConversation = useCallback((id: string) => {
    pendingDeltaCtrlRef.current?.cancel();
    pendingDeltaCtrlRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;
    lastHydratedDataRef.current = null;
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

      // Coalesce bursty text_delta events into at most one React commit per animation frame.
      let pendingDelta = "";
      let rafId: number | null = null;

      const cancelPendingRaf = () => {
        if (rafId !== null && typeof cancelAnimationFrame === "function") {
          cancelAnimationFrame(rafId);
        }
        rafId = null;
      };

      const flushPendingDelta = () => {
        cancelPendingRaf();
        if (!pendingDelta) return;
        const targetId = activeAssistantId;
        const delta = pendingDelta;
        pendingDelta = "";
        setMessages((prev) =>
          updateMessageById(prev, targetId, (m) => ({ ...m, text: m.text + delta })),
        );
      };

      const deltaCtrl = {
        flush: flushPendingDelta,
        cancel: () => {
          cancelPendingRaf();
          pendingDelta = "";
        },
      };
      pendingDeltaCtrlRef.current = deltaCtrl;

      const scheduleDeltaFlush = () => {
        if (rafId !== null) return;
        if (typeof requestAnimationFrame === "function") {
          rafId = requestAnimationFrame(() => {
            rafId = null;
            if (controller.signal.aborted || !pendingDelta) return;
            flushPendingDelta();
          });
        } else {
          flushPendingDelta();
        }
      };

      try {
        await streamAtlasChat({
          conversationId,
          message: text,
          context: { route },
          signal: controller.signal,
          onEvent: (evt) => {
            if (controller.signal.aborted) return;
            if (evt.type === "text_delta") {
              pendingDelta += evt.data.delta;
              scheduleDeltaFlush();
              return;
            }
            // Flush buffered text before any structural state transition so order is exact.
            flushPendingDelta();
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
            } else if (evt.type === "tool_use_start") {
              const targetId = activeAssistantId;
              const nextTool: AtlasToolCallState = {
                id: evt.data.id,
                name: evt.data.name,
                args: evt.data.args,
                status: "running",
              };
              setMessages((prev) =>
                updateMessageById(prev, targetId, (m) => ({
                  ...m,
                  toolCalls: [...(m.toolCalls ?? []), nextTool],
                })),
              );
            } else if (evt.type === "tool_use_end") {
              const targetId = activeAssistantId;
              const toolEnd = evt.data;
              setMessages((prev) =>
                updateMessageById(prev, targetId, (m) => ({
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
                })),
              );
            } else if (evt.type === "usage") {
              const targetId = activeAssistantId;
              const usage = evt.data;
              setLastUsage(usage);
              setMessages((prev) =>
                updateMessageById(prev, targetId, (m) => ({ ...m, usage })),
              );
            } else if (evt.type === "error") {
              const targetId = activeAssistantId;
              const errMsg = evt.data.message;
              setError(errMsg);
              setMessages((prev) =>
                updateMessageById(prev, targetId, (m) => ({
                  ...m,
                  error: errMsg,
                  streaming: false,
                })),
              );
            } else if (evt.type === "done") {
              const targetId = activeAssistantId;
              const totalUsage = evt.data.totalUsage;
              setLastUsage(totalUsage);
              setMessages((prev) =>
                updateMessageById(prev, targetId, (m) => ({
                  ...m,
                  usage: totalUsage,
                  streaming: false,
                })),
              );
            }
          },
        });

        if (controller.signal.aborted) return;
        flushPendingDelta();
        const finalTargetId = activeAssistantId;
        setMessages((prev) =>
          updateMessageById(prev, finalTargetId, (m) =>
            m.streaming ? { ...m, streaming: false } : m,
          ),
        );
        void utils.atlas.listConversations.invalidate();
        void utils.atlas.todayUsage.invalidate();
        void utils.atlas.listMessages?.invalidate({ conversationId });
      } catch (err) {
        if (controller.signal.aborted || (err as { name?: string })?.name === "AbortError") {
          deltaCtrl.cancel();
          return;
        }
        flushPendingDelta();
        const msg =
          err instanceof AtlasStreamError
            ? err.message
            : err instanceof Error
              ? err.message
              : "Failed to reach Atlas.";
        setError(msg);
        setMessages((prev) =>
          updateMessageById(prev, activeAssistantId, (m) => ({
            ...m,
            error: msg,
            streaming: false,
          })),
        );
      } finally {
        if (pendingDeltaCtrlRef.current === deltaCtrl) {
          pendingDeltaCtrlRef.current = null;
        }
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
      pendingDeltaCtrlRef.current?.cancel();
      pendingDeltaCtrlRef.current = null;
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
