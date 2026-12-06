import { Home, Monitor } from "lucide-react";
import "./tool-header.css";

type ToolHeaderProps = {
  onHome: () => void;
  status: string;
  brandTestId: string;
  homeTestId: string;
  statusTestId: string;
};

export function ToolHeader({
  onHome,
  status,
  brandTestId,
  homeTestId,
  statusTestId,
}: ToolHeaderProps) {
  return (
    <header className="tool-app-header">
      <button
        className="tool-app-brand"
        type="button"
        onClick={onHome}
        aria-label="Editz' Monopoly home"
        data-testid={brandTestId}
      >
        <img
          className="tool-app-brand-logo"
          src={`${import.meta.env.BASE_URL}logo.png`}
          alt=""
        />
        <span className="tool-app-brand-copy">
          <strong>Editz' Monopoly</strong>
          <small>LOCAL VIDEO EDITING</small>
        </span>
      </button>

      <div className="tool-app-header-actions">
        <button
          className="tool-app-home"
          type="button"
          onClick={onHome}
          data-testid={homeTestId}
        >
          <Home size={13} aria-hidden="true" />
          <span>Home</span>
        </button>
        <span className="tool-app-status" data-testid={statusTestId}>
          <Monitor size={13} aria-hidden="true" />
          <span>{status}</span>
        </span>
      </div>
    </header>
  );
}
