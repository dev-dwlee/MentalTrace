import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

export interface PaletteCommand {
  id: string;
  label: string;
  group: string;
  shortcut?: string;
  keywords?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commands: PaletteCommand[];
}

export function CommandPalette({ open, onOpenChange, commands }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        (c.keywords && c.keywords.toLowerCase().includes(q))
    );
  }, [commands, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [filtered.length]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Navigate Command Palette purely by physical KeyboardEvent.code
    if (e.code === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
    } else if (e.code === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
    } else if (e.code === 'Enter') {
      e.preventDefault();
      const item = filtered[activeIdx];
      if (item) {
        onOpenChange(false);
        item.onSelect();
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        id="command-palette"
        className="max-w-[520px] p-0 overflow-hidden"
        aria-describedby="cmd-desc"
      >
        <DialogTitle className="sr-only">커맨드 팔레트</DialogTitle>
        <DialogDescription id="cmd-desc" className="sr-only">
          물리 키코드 단축키로 모든 기능과 탭을 실행합니다
        </DialogDescription>
        <div className="flex items-center gap-2.5 border-b border-[var(--line)] px-4 py-3 bg-[var(--panel3)]">
          <Search className="h-4 w-4 text-[var(--primary)] shrink-0" />
          <input
            ref={inputRef}
            id="cmd-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="명령 검색 (예: 모니터링, 반응검사, 보안, 테마)..."
            className="w-full bg-transparent text-[13px] font-semibold text-[var(--ink)] placeholder:text-[var(--faint)] outline-none"
          />
          <kbd>Esc</kbd>
        </div>
        <div className="max-h-[340px] overflow-y-auto p-2 flex flex-col gap-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--muted)]">일치하는 명령이 없습니다.</div>
          ) : (
            filtered.map((cmd, idx) => (
              <button
                key={cmd.id}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => {
                  onOpenChange(false);
                  cmd.onSelect();
                }}
                className={`w-full flex items-center justify-between gap-3 rounded-[9px] px-3 py-2.5 text-left text-[12.5px] font-semibold transition-colors cursor-pointer ${
                  idx === activeIdx
                    ? 'bg-[var(--primary-soft)] text-[var(--primary)] border border-[var(--primary-line)]'
                    : 'text-[var(--slate)] border border-transparent hover:bg-[var(--panel2)]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--faint)] min-w-[64px]">
                    {cmd.group}
                  </span>
                  <span>{cmd.label}</span>
                </div>
                {cmd.shortcut && <kbd>{cmd.shortcut}</kbd>}
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
