import React from "react";

interface AppShellProps {
  sidebar: React.ReactNode;
  topbar: React.ReactNode;
  workbench: React.ReactNode;
  simulator?: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  sidebar,
  topbar,
  workbench,
  simulator,
}) => {
  return (
    <div className="app-container">
      {sidebar}
      <div className="main-content">
        {topbar}
        <div className="workspace-panels">
          <div className="workbench-column">{workbench}</div>
          {simulator && <div className="simulator-column">{simulator}</div>}
        </div>
      </div>
    </div>
  );
};
