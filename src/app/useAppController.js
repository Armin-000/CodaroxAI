import { useEffect, useRef, useState } from "react";
import { STORAGE_KEYS } from "../config/constants.js";
import { useAttachments } from "../features/attachments/hooks/useAttachments.js";
import { useChatSession } from "../features/chat/hooks/useChatSession.js";
import { useHistory } from "../features/history/hooks/useHistory.js";
import { useSettings } from "../features/settings/hooks/useSettings.js";
import { useVoice } from "../features/voice/hooks/useVoice.js";
import { usePresentationStudio } from "../features/presentations/hooks/usePresentationStudio.js";
import { useFormsStudio } from "../features/forms/hooks/useFormsStudio.js";

export function useAppController() {
  const settingsState = useSettings();
  const attachmentsState = useAttachments();
  const presentationStudio = usePresentationStudio();
  const formsStudio = useFormsStudio();
  const resolveView = () => window.location.pathname === "/studio/presentations" ? "presentations" : window.location.pathname === "/studio/forms" ? "forms" : "chat";
  const [activeView, setActiveView] = useState(resolveView);
  const historyState = useHistory();
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    if (window.matchMedia?.("(max-width: 700px)").matches) return false;
    return localStorage.getItem(STORAGE_KEYS.sidebar) !== "false";
  });

  useEffect(() => {
    const onPopState = () => {
      const next = resolveView();
      if (next === "presentations") presentationStudio.goHome();
      if (next === "forms") formsStudio.goHome();
      setActiveView(next);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  function navigateTo(view) {
    // Entering Presentations always opens its library/home, even when the
    // user clicks the currently active sidebar icon. Chat history is separate.
    if (view === "presentations") presentationStudio.goHome();
    if (view === "forms") formsStudio.goHome();
    const path = view === "presentations" ? "/studio/presentations" : view === "forms" ? "/studio/forms" : "/";
    if (window.location.pathname !== path) window.history.pushState({}, "", path);
    setActiveView(view);
    if (window.matchMedia?.("(max-width: 700px)").matches) setSidebarOpen(false);
  }

  const speakRef = useRef(() => {});
  const voiceStateRef = useRef({ voiceMode: false, voiceEnabled: true });
  const restoreAttemptedRef = useRef(false);

  const chatState = useChatSession({
    settings: settingsState.settings,
    attachments: attachmentsState.attachments,
    setAttachments: attachmentsState.setAttachments,
    activeDocuments: attachmentsState.activeDocuments,
    setActiveDocuments: attachmentsState.setActiveDocuments,
    upsertHistoryEntry: historyState.upsertHistoryEntry,
    updateHistoryEntry: historyState.updateHistoryEntry,
    speak: (text) => speakRef.current(text),
    shouldSpeak: () => {
      const voice = voiceStateRef.current;
      return voice.voiceMode && voice.voiceEnabled && settingsState.settings.autoSpeak;
    },
  });

  // Presentation generation uses the same public AI request quota as chat.
  // Refresh the shared counter after an outline is successfully created.
  useEffect(() => {
    if (presentationStudio.outlineRevision === 0) return;
    let cancelled = false;
    fetch("/api/quota", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => {
        if (!cancelled && data?.quota?.chat) chatState.applyChatQuota(data.quota.chat);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [presentationStudio.outlineRevision]);

  // Forms and Presentations share the existing public AI chat quota.
  useEffect(() => {
    if (formsStudio.revision === 0) return;
    let cancelled = false;
    fetch("/api/quota", { cache: "no-store" }).then((response) => response.json()).then((data) => {
      if (!cancelled && data?.quota?.chat) chatState.applyChatQuota(data.quota.chat);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [formsStudio.revision]);

  const voiceState = useVoice({
    settings: settingsState.settings,
    input: chatState.input,
    setInput: chatState.setInput,
    streaming: chatState.streaming,
    onFinalText: chatState.submitMessage,
  });

  speakRef.current = voiceState.speak;
  voiceStateRef.current = {
    voiceMode: voiceState.voiceMode,
    voiceEnabled: voiceState.voiceEnabled,
  };

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.sidebar, sidebarOpen ? "true" : "false");
  }, [sidebarOpen]);

  useEffect(() => {
    if (restoreAttemptedRef.current) return;

    restoreAttemptedRef.current = true;

    const focusComposer = () => {
      if (window.location.pathname.startsWith("/studio/")) return;
      if (
        settingsState.settings
          .focusComposerAutomatically === false
      ) {
        return;
      }

      window.requestAnimationFrame(() => {
        window.setTimeout(
          () =>
            chatState.textareaRef.current
              ?.focus?.(),
          0
        );
      });
    };


    if (
      settingsState.settings
        .restoreLastConversation === false
    ) {
      focusComposer();
      return;
    }


    const storedId =
      localStorage.getItem(
        STORAGE_KEYS.lastConversation
      );


    /*
     * If the user intentionally left Codarox
     * on a fresh New chat, respect that.
     */
    if (storedId === "__new__") {
      focusComposer();
      return;
    }


    const item =
      historyState.history.find(
        (entry) =>
          entry.id === storedId
      ) ||
      (
        !storedId
          ? historyState.history[0]
          : null
      );


    if (item) {
      chatState.openHistory(item);

      localStorage.setItem(
        STORAGE_KEYS.lastConversation,
        item.id
      );
    }


    focusComposer();
  }, []);


  /*
   * When a new conversation gets its first saved ID,
   * remember it automatically.
   */
  useEffect(() => {
    if (
      !chatState.activeHistoryId
    ) {
      return;
    }

    localStorage.setItem(
      STORAGE_KEYS.lastConversation,
      chatState.activeHistoryId
    );
  }, [chatState.activeHistoryId]);

  useEffect(() => {
    function handleNewChatShortcut(event) {
      const isShortcut = event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey);
      if (!isShortcut) return;
      event.preventDefault();
      event.stopPropagation();
      resetChat();
    }
    window.addEventListener("keydown", handleNewChatShortcut);
    return () => window.removeEventListener("keydown", handleNewChatShortcut);
  }, [settingsState.settings.focusComposerAutomatically]);

  function focusComposerSoon() {
    if (
      settingsState.settings
        .focusComposerAutomatically === false
    ) {
      return;
    }

    window.requestAnimationFrame(() => {
      window.setTimeout(
        () =>
          chatState.textareaRef.current
            ?.focus?.(),
        0
      );
    });
  }

  function resetChat() {
    navigateTo("chat");
    voiceState.recognitionRef.current?.abort?.();

    chatState.resetChat();

    /*
     * Remember that the user deliberately
     * left the app on a fresh conversation.
     */
    localStorage.setItem(
      STORAGE_KEYS.lastConversation,
      "__new__"
    );

    focusComposerSoon();

    if (
      window.matchMedia?.(
        "(max-width: 700px)"
      ).matches
    ) {
      setSidebarOpen(false);
    }
  }

  function openHistory(item) {
    navigateTo("chat");
    voiceState.recognitionRef.current?.abort?.();

    chatState.openHistory(item);

    localStorage.setItem(
      STORAGE_KEYS.lastConversation,
      item.id
    );

    focusComposerSoon();

    if (
      window.matchMedia?.(
        "(max-width: 700px)"
      ).matches
    ) {
      setSidebarOpen(false);
    }
  }

  function deleteHistoryItem(id, event) {
    event?.stopPropagation?.();

    if (
      settingsState.settings
        .confirmBeforeDelete !== false &&
      !window.confirm(
        "Delete this conversation?"
      )
    ) {
      return;
    }

    historyState.setHistory(
      (items) =>
        items.filter(
          (item) =>
            item.id !== id
        )
    );

    if (
      chatState.activeHistoryId === id
    ) {
      resetChat();
    }
  }

  function clearHistory() {
    if (
      historyState.history.length > 0 &&
      settingsState.settings
        .confirmBeforeDelete !== false &&
      !window.confirm(
        "Clear all saved conversations?"
      )
    ) {
      return;
    }

    historyState.setHistory([]);

    localStorage.setItem(
      STORAGE_KEYS.lastConversation,
      "__new__"
    );

    if (
      chatState.activeHistoryId
    ) {
      resetChat();
    } else {
      focusComposerSoon();
    }
  }

  function commitRename(id) {
    historyState.commitRename(id, (clean) => {
      if (chatState.activeHistoryId === id) chatState.setActiveTitle(clean);
    });
  }

  function toggleVoiceListening() {
    voiceState.toggleVoiceListening(chatState.submitMessage);
  }

  function openVoiceMode() {
    voiceState.openVoiceMode(chatState.submitMessage);
  }

  return {
    ...settingsState,
    ...attachmentsState,
    ...historyState,
    ...chatState,
    ...voiceState,
    presentationStudio,
    formsStudio,
    activeView,
    navigateTo,
    sidebarOpen,
    setSidebarOpen,
    resetChat,
    openHistory,
    deleteHistoryItem,
    clearHistory,
    commitRename,
    toggleVoiceListening,
    openVoiceMode,
  };
}
