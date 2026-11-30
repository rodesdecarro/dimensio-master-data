import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';

/** React Router keeps the position in the history stack in history.state.idx. */
const currentIdx = () => ((window.history.state as { idx?: number } | null)?.idx ?? 0);

/**
 * Back / forward through the app's own history (same as the browser buttons, and Alt+←/→).
 * Back is disabled at the first screen of this tab; forward only after going back.
 */
export function NavArrows() {
  const navigate = useNavigate();
  const location = useLocation();
  const type = useNavigationType();
  const idx = currentIdx();
  const [max, setMax] = useState(idx);

  useEffect(() => {
    // a new screen (PUSH) drops the forward history; going back/forward (POP) or replacing keeps it
    setMax((m) => (type === 'PUSH' ? idx : Math.max(m, idx)));
  }, [location.key, type, idx]);

  return (
    <div className="nav-arrows">
      <button type="button" title="Back (Alt+←)" aria-label="Back" disabled={idx <= 0} onClick={() => navigate(-1)}>
        ←
      </button>
      <button type="button" title="Forward (Alt+→)" aria-label="Forward" disabled={idx >= max} onClick={() => navigate(1)}>
        →
      </button>
    </div>
  );
}
