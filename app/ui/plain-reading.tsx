import { useId, type ReactNode } from 'react';

export function PlainReading({children,calendar=false}:{children:ReactNode;calendar?:boolean}) {
    const label=useId();
    return <section className="plain-reading" aria-labelledby={label}>
        <p className="plain-reading-label" id={label}>In plain language</p>
        {children}
        <p className="plain-reading-note"><small>A black swan is a rare, unexpected event with a large impact. {calendar
            ?'It could disrupt local viewing plans. The phase times come from the Moon’s orbit.'
            :'Such an event could put the outcome far outside this estimate.'}</small></p>
    </section>;
}
