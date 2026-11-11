import { Composer } from "../features/chat/components/Composer.jsx";
import { Conversation } from "../features/chat/components/Conversation.jsx";
import { Topbar } from "../features/chat/components/Topbar.jsx";
import { Sidebar } from "../features/navigation/components/Sidebar.jsx";
import { SettingsModal } from "../features/settings/components/SettingsModal.jsx";

export function AppShell() {
  return (
    <div className="app-shell">
      <Sidebar />
      <main className="main">
        <Topbar />
        <div className="conversation-region">
          <Conversation />
        </div>
        <Composer />
      </main>
      <SettingsModal />
    </div>
  );
}
