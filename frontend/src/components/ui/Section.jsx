import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '../../utils/helpers';
import { loadCollapsed, setCollapsed } from '../../utils/sections';

// A section with a header that opens and closes it. The state is remembered per `id`.
// Every collapsible section uses this one, so they all look and behave the same.
export default function Section({ id, title, count, accent = false, actions, className, headerClassName, children }) {
  const [open, setOpen] = useState(() => !loadCollapsed().has(id));
  const toggle = () => {
    setCollapsed(id, open);
    setOpen(!open);
  };
  return (
    <section id={id} className={cn("space-y-4", className)}>
      <div className={cn("flex items-center gap-3 flex-wrap", headerClassName)}>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className={cn(
            "inline-flex items-center gap-2 text-sm font-bold tracking-widest uppercase transition-colors focus:outline-none focus-visible:text-white",
            accent ? "text-ps-blue hover:text-white" : "text-zinc-500 hover:text-white"
          )}
        >
          <ChevronRight className={cn("w-4 h-4 transition-transform", open && "rotate-90")} />
          <span>{title}{count > 0 && ` (${count})`}</span>
        </button>
        {actions}
      </div>
      {open && children}
    </section>
  );
}
