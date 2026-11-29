import type { Metal } from '@/lib/core/economy';
import { Hexagon, Diamond, Circle } from 'lucide-react';
export function Coin({ metal = 'copper' }: {
    metal?: Metal;
}) { const Icon = metal === 'copper' ? Circle : metal === 'silver' ? Diamond : Hexagon; return <span className={`metal-icon ${metal}`} aria-hidden="true"><Icon size={26} strokeWidth={1.6}/><i /></span>; }
export function Brand() {
    // eslint-disable-next-line @next/next/no-html-link-for-pages -- Home must remount Explore even when a nested workspace view already has the URL "/".
    return <a className="brand" href="/">
        <span className="brandmark" aria-hidden="true"><span className="brand-e">e</span><span className="brand-n">N</span></span>
        <span>necessity<span className="brand-period">.</span><span className="sr-only"> home</span></span>
    </a>;
}
