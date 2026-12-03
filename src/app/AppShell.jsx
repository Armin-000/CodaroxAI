import { useApp } from "./AppContext.jsx";
import { PresentationStudio } from "../features/presentations/components/PresentationStudio.jsx";
import { FormsStudio } from "../features/forms/components/FormsStudio.jsx";
import { Composer } from "../features/chat/components/Composer.jsx";
import { Conversation } from "../features/chat/components/Conversation.jsx";
import { Topbar } from "../features/chat/components/Topbar.jsx";
import { Sidebar } from "../features/navigation/components/Sidebar.jsx";
import { SettingsModal } from "../features/settings/components/SettingsModal.jsx";

export function AppShell() {
  const app = useApp();
  return (
    <div className="app-shell">
      <Sidebar />
      <main className={`main ${app.activeView === "presentations" ? "main-presentation" : app.activeView === "forms" ? "main-forms" : ""}`}>
        <Topbar />
        {app.activeView === "presentations" ? (
          <div className="presentation-region"><PresentationStudio /></div>
        ) : app.activeView === "forms" ? (
          <div className="forms-region"><FormsStudio /></div>
        ) : (
          <>
            <div className="conversation-region"><Conversation /></div>
            <Composer />
          </>
        )}
      </main>
      <SettingsModal />
    </div>
  );
}
