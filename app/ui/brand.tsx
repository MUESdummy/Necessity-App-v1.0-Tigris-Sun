import type { Metal } from '@/lib/core/economy';
import { Hexagon, Diamond, Circle } from 'lucide-react';
export function Coin({ metal = 'copper' }: {
    metal?: Metal;
}) { const Icon = metal === 'copper' ? Circle : metal === 'silver' ? Diamond : Hexagon; return <span className={`metal-icon ${metal}`} aria-hidden="true"><Icon size={26} strokeWidth={1.6}/><i /></span>; }
export function Brand() { return <div className="brand"><span className="brandmark" aria-hidden="true"><span className="brand-e">e</span><span className="brand-n">N</span></span><span>necessity<span className="brand-period">.</span></span></div>; }
