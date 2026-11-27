'use client';
import { useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { meccaTime, type PredictionRecord } from '@/lib/core/predictions';
import { horizonTier } from '@/lib/core/economy';
import { RETURN_THRESHOLDS } from '@/lib/core/token-policy';
export function LockConfirmation({ record }: {
    record: PredictionRecord;
}) {
    const [open, setOpen] = useState(false), [understood, setUnderstood] = useState(false), [reviewAt, setReviewAt] = useState(0);
    const metal = horizonTier([12, 28, 84].includes(record.days) ? record.days : 12), threshold = RETURN_THRESHOLDS[metal];
    return <><Button variant="outline" onClick={() => { setReviewAt(Date.now()); setUnderstood(false); setOpen(true); }}><LockKeyhole />Review lock terms</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent className="welcome-dialog"><DialogHeader><DialogTitle>Confirm before committing a token</DialogTitle><DialogDescription>Are you sure you want to commit 1 {metal} to this prediction? It will leave your available balance until resolution, and is spent if the result meets the threshold.</DialogDescription></DialogHeader><div className="lock-summary"><strong>{record.question}</strong><dl><dt>Token</dt><dd>1 {metal} · {record.days} days</dd><dt>Confirmation reviewed</dt><dd>{meccaTime(reviewAt)}</dd><dt>Actual lock & maturity timestamps</dt><dd>Not set — no eligible forecast yet. Both will be fixed by the server before confirmation.</dd><dt>Expected prediction & range</dt><dd>Not available — evidence reviews pending</dd><dt>Chance of missing the threshold</dt><dd>Not available — no calibrated probability</dd><dt>Full token return</dt><dd>Below {threshold}% measured price accuracy</dd><dt>Token spent</dt><dd>At {threshold}% or above · returned to the app’s reserve</dd><dt>Price score</dt><dd>100 × max(0, 1 − |A − F| / F), for positive prices. Allowed deviation: ±{100-threshold}% of the locked forecast, inclusive.</dd></dl></div><p className="muted-note">A refund returns the original token only. It does not reimburse losses on investments. Missing outcome data uses the pre-agreed timeout refund rule. Live revisions never overwrite the locked prediction.</p><label className="accept-line"><Checkbox checked={understood} onCheckedChange={v => setUnderstood(v === true)}/><span>I understand when my token is spent and when it returns in full.</span></label><label className="field-label">Four-digit transaction PIN<Input type="password" inputMode="numeric" maxLength={4} disabled placeholder="Available when the forecast is eligible" autoComplete="off"/></label><Button disabled><LockKeyhole />Awaiting a validated forecast</Button><p className="muted-note">No token has been transferred. This preview blocks confirmation until the forecast, immutable terms and PIN verification can all be validated.</p></DialogContent></Dialog></>;
}
