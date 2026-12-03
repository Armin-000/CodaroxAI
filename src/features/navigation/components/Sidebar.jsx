import {
  History,
  MessageSquarePlus,
  PanelLeftClose,
  Presentation,
  ClipboardList,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { useApp } from "../../../app/AppContext.jsx";
import { Logo } from "../../../components/ui/Logo.jsx";
import { formatTokens } from "../../../lib/format.js";
import { HistoryRow } from "./HistoryRow.jsx";

export function Sidebar() {
  const app = useApp();

  return (
    <>
      <aside className={`sidebar ${app.sidebarOpen ? "open" : "closed"}`}>
        <div className="sidebar-top">
          <div className="brand"><Logo size={28} /><span>Codarox AI</span></div>
          <button className="icon-button" aria-label="Close sidebar" onClick={() => app.setSidebarOpen(false)}>
            <PanelLeftClose size={18} />
          </button>
        </div>

        <button className="new-chat" onClick={app.resetChat}>
          <MessageSquarePlus size={17} />
          <span>New chat</span>
          <kbd>⌘ K</kbd>
        </button>

        <nav className="sidebar-studio-nav" aria-label="Studio">
          <div className="side-label sidebar-studio-heading">Studio</div>
        <button
          type="button"
          className={`sidebar-studio-link ${app.activeView === "presentations" ? "active" : ""}`}
          onClick={() => app.navigateTo("presentations")}
          aria-current={app.activeView === "presentations" ? "page" : undefined}
        >
          <Presentation size={17} />
          <span>Presentations</span>
        </button>

        <button
          type="button"
          className={`sidebar-studio-link sidebar-forms-link ${app.activeView === "forms" ? "active" : ""}`}
          onClick={() => app.navigateTo("forms")}
          aria-current={app.activeView === "forms" ? "page" : undefined}
        >
          <ClipboardList size={17} />
          <span>Forms</span>
        </button>

        </nav>

        <div className="side-section">
          <div className="side-label-row">
            <div className="side-label">Conversations</div>
            {app.history.length > 0 && (
              <button
                type="button"
                className="clear-history"
                onClick={app.clearHistory}
                aria-label="Clear conversation history"
              >
                Clear
              </button>
            )}
          </div>

          {app.history.length > 0 && (
            <div className="history-search">
              <Search size={14} />
              <input
                type="search"
                value={app.historySearch}
                onChange={(event) => app.setHistorySearch(event.target.value)}
                placeholder="Search chats"
                aria-label="Search conversations"
                autoComplete="off"
              />
              {app.historySearch && (
                <button
                  type="button"
                  onClick={() => app.setHistorySearch("")}
                  aria-label="Clear search"
                  title="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          )}

          {app.historySearch.trim() && app.filteredHistory.length === 0 && (
            <div className="history-empty" role="status">
              <span>No conversations found</span>
              <small>Try a different search.</small>
            </div>
          )}

          {app.pinnedHistory.length > 0 && (
            <>
              <div className="history-group-label">Pinned</div>
              {app.pinnedHistory.map((item) => (
                <HistoryRow key={item.id} app={app} item={item} />
              ))}
            </>
          )}

          {app.pinnedHistory.length > 0 && app.recentHistory.length > 0 && (
            <div className="history-group-label history-group-recent">Recent</div>
          )}

          {app.recentHistory.map((item) => (
            <HistoryRow key={item.id} app={app} item={item} />
          ))}
        </div>

        <div className="sidebar-bottom">
          <button className="sidebar-action" onClick={() => app.setSettingsOpen(true)}>
            <Settings2 size={17} /><span>Settings</span>
          </button>

          <div className="quota-summary-card quota-summary-simple">
            <div className="quota-summary-row">
              <span className="quota-summary-title">Public beta</span>
              <span className="quota-summary-plan">
                {app.requestUsage.count} / {app.requestUsage.limit} requests
              </span>
            </div>
          </div>

          <div className={`context-meter ${app.contextState}`}>
            <div className="context-meter-heading"><span>Active context</span><span>{Math.round(app.contextPercent)}%</span></div>
            <div className="context-progress" aria-label={`${Math.round(app.contextPercent)}% context used`}><span style={{ width: `${app.contextPercent}%` }} /></div>
            <div className="context-meter-meta">
              <span>{formatTokens(app.contextUsage.totalTokens)} / {formatTokens(app.contextUsage.contextLimit)}</span><span>tokens</span>
            </div>
            {app.contextState !== "normal" && (
              <div className="context-meter-note">
                {app.contextState === "full"
                  ? "Context is full — start a New chat."
                  : app.contextState === "danger"
                    ? "Almost full — start a new chat soon."
                    : "Long conversation — context is filling up."}
              </div>
            )}
          </div>
        </div>
      </aside>

      {!app.sidebarOpen && (
        <aside className="sidebar-dock" aria-label="Collapsed sidebar">
          <div className="dock-top">
            <button
              type="button"
              className="dock-logo dock-button"
              onClick={() => app.setSidebarOpen(true)}
              data-tooltip="Open sidebar"
              aria-label="Open sidebar"
            >
              <Logo size={30} />
            </button>
            <div className="dock-separator" />
            <button
              type="button"
              className={`dock-button ${!app.activeHistoryId && !app.settingsOpen && app.activeView === "chat" ? "active" : ""}`}
              onClick={app.resetChat}
              data-tooltip="New chat"
              aria-label="New chat"
              aria-current={!app.activeHistoryId && !app.settingsOpen && app.activeView === "chat" ? "page" : undefined}
            >
              <MessageSquarePlus size={20} />
            </button>
            <nav className="dock-studio-group" aria-label="Studio">
              <button
                type="button"
                className={`dock-button ${app.activeView === "presentations" ? "active" : ""}`}
                onClick={() => app.navigateTo("presentations")}
                data-tooltip="Presentations"
                aria-label="Presentations"
                aria-current={app.activeView === "presentations" ? "page" : undefined}
              >
                <Presentation size={20} />
              </button>
              <button
                type="button"
                className={`dock-button ${app.activeView === "forms" ? "active" : ""}`}
                onClick={() => app.navigateTo("forms")}
                data-tooltip="Forms"
                aria-label="Forms"
                aria-current={app.activeView === "forms" ? "page" : undefined}
              >
                <ClipboardList size={20} />
              </button>
            </nav>
            <button
              type="button"
              className={`dock-button ${app.activeHistoryId && !app.settingsOpen && app.activeView === "chat" ? "active" : ""}`}
              onClick={() => app.setSidebarOpen(true)}
              data-tooltip="Conversations"
              aria-label="Conversations"
              aria-current={app.activeHistoryId && !app.settingsOpen && app.activeView === "chat" ? "page" : undefined}
            >
              <History size={20} />
            </button>
          </div>
          <div className="dock-bottom">
            <button
              type="button"
              className={`dock-button ${app.settingsOpen ? "active" : ""}`}
              onClick={() => app.setSettingsOpen(true)}
              data-tooltip="Settings"
              aria-label="Settings"
              aria-current={app.settingsOpen ? "page" : undefined}
            >
              <Settings2 size={20} />
            </button>
            <div
              className="dock-quota"
              data-tooltip={`Public beta requests: ${app.requestUsage.count} / ${app.requestUsage.limit}`}
            >
              {app.requestUsage.count}/{app.requestUsage.limit}
            </div>
            <div className={`dock-context ${app.contextState}`} data-tooltip={`Active context ${Math.round(app.contextPercent)}%`}><span>{Math.round(app.contextPercent)}%</span></div>
          </div>
        </aside>
      )}
    </>
  );
}
