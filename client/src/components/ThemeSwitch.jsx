import { useRef } from 'react';
import { flushSync } from 'react-dom';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

const OPTIONS = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
];

export default function ThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  const running = useRef(null);
  const sequence = useRef(0);

  function select(next, event) {
    const request = ++sequence.current;
    const root = document.documentElement;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (running.current) {
      running.current.skipTransition?.();
      running.current = null;
      root.classList.remove('dt-theme-reveal');
      setTheme(next);
      return;
    }
    if (next === resolvedTheme || reduced || typeof document.startViewTransition !== 'function') {
      setTheme(next);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    root.style.setProperty('--dt-theme-x', x + 'px');
    root.style.setProperty('--dt-theme-y', y + 'px');
    root.style.setProperty('--dt-theme-radius', Math.ceil(radius) + 'px');
    root.classList.add('dt-theme-reveal');
    let transition;
    try {
      transition = document.startViewTransition(() => {
        if (sequence.current === request) flushSync(() => setTheme(next));
      });
    } catch {
      root.classList.remove('dt-theme-reveal');
      setTheme(next);
      return;
    }
    running.current = transition;
    transition.ready?.catch(() => {});
    const cleanup = () => {
      if (running.current === transition) {
        running.current = null;
        root.classList.remove('dt-theme-reveal');
      }
    };
    transition.finished.then(cleanup, cleanup);
  }

  return (
    <div role="group" aria-label="Color theme" className="dt-theme-switch" data-theme={resolvedTheme}>
      <span aria-hidden="true" className="dt-theme-thumb" />
      {OPTIONS.map(({ id, label, icon: Icon }) => (
        <button key={id} type="button" aria-pressed={resolvedTheme === id}
          onClick={(event) => select(id, event)} className="dt-theme-choice">
          <Icon aria-hidden="true" size={14} strokeWidth={2} />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
