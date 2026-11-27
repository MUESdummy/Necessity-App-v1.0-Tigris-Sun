import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
export type ExportData = {
    exportedAt: string;
    timezone: string;
    method: string;
    records: Record<string, unknown>[];
};
export async function predictionPDF(data: ExportData, fontBytes: Uint8Array) {
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const font = await doc.embedFont(fontBytes, { subset: true });
    doc.setTitle('Necessity — previous predictions');
    doc.setAuthor('Necessity');
    let page = doc.addPage([595.28, 841.89]), y = 780, pageNumber = 0;
    const blue = rgb(.17, .31, .91), ink = rgb(.1, .14, .22), grey = rgb(.39, .44, .52), red = rgb(.7, .15, .2);
    function footer() { page.drawText('Necessity · Research preview · ' + (++pageNumber), { x: 45, y: 30, size: 8, font, color: grey }); }
    function line(text: string, size = 10, color = ink) {
        const words = text.replace(/[\r\n]+/g, ' ').split(/\s+/);
        let current = '';
        const emit = () => { if (y < 65) {
            footer();
            page = doc.addPage([595.28, 841.89]);
            y = 790;
        } page.drawText(current, { x: 45, y, size, font, color }); y -= size * 1.7; current = ''; };
        for (const word of words) {
            if (font.widthOfTextAtSize((current ? current + ' ' : '') + word, size) <= 500) {
                current += (current ? ' ' : '') + word;
                continue;
            }
            if (current)
                emit();
            for (const character of word) {
                if (font.widthOfTextAtSize(current + character, size) > 500)
                    emit();
                current += character;
            }
        }
        if (current)
            emit();
    }
    line('necessity.', 24, blue);
    y -= 6;
    line('Previous predictions', 18);
    line('All displayed times use Mecca time (Asia/Riyadh, UTC+03:00).', 9, grey);
    line('Exported: ' + new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', dateStyle: 'full', timeStyle: 'long' }).format(new Date(data.exportedAt)), 9, grey);
    y -= 18;
    if (!data.records.length)
        line('No predictions match this export.');
    for (const [index, r] of data.records.entries()) {
        if (y < 260) {
            footer();
            page = doc.addPage([595.28, 841.89]);
            y = 790;
        }
        line(String(index + 1).padStart(2, '0') + ' / ' + String(r.field), 10, blue);
        line(String(r.question), 13);
        y -= 5;
        const fields = [['Reference', r.id], ['Horizon', String(r.horizonDays) + ' days'], ['Status', String(r.status).replaceAll('_', ' ')], ['Asked', r.askedAtMecca], ['Prediction issued', r.predictionIssuedAtMecca], ['Maturity', r.maturesAtMecca], ['Forecast range', r.forecastInterval], ['Measured accuracy', r.measuredAccuracy], ['Exact score fraction', r.accuracyExactFraction], ['Point estimate', r.pointEstimate], ['Observed value', r.observedValue], ['Unit', r.unit], ['Outcome observed', r.observedAtMecca], ['Outcome source', r.outcomeSource]];
        for (const [label, value] of fields)
            line(`${label}: ${value ?? 'Not yet available'}`, 9, label === 'Measured accuracy' && Number.parseFloat(String(value)) < 50 ? red : ink);
        y -= 20;
    }
    line('Accuracy is a realized point-price closeness score where applicable, not the probability of success. Forecast interval coverage is a separate measure. Unresolved requests have no measured accuracy. No prediction is guaranteed. Do not use this proof of concept for bets or investment decisions.', 8, grey);
    footer();
    return doc.save();
}
export function downloadBlob(content: BlobPart, name: string, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function downloadPredictions(format: 'json' | 'pdf', id?: string, through?: string) {
    const params = new URLSearchParams();
    if (id)
        params.set('id', id);
    if (through)
        params.set('through', through);
    const response = await fetch('/api/export?' + params, { cache: 'no-store' }), data: any = await response.json();
    if (!response.ok)
        throw new Error(data.error || 'The export could not be created.');
    const name = 'necessity-' + (id || through || 'predictions');
    if (format === 'json') {
        downloadBlob(JSON.stringify(data, null, 2), name + '.json', 'application/json');
        return;
    }
    const fontResponse = await fetch('/fonts/DejaVuSans.ttf');
    if (!fontResponse.ok)
        throw new Error('The PDF font could not be loaded. Please try again.');
    const bytes = await predictionPDF(data, new Uint8Array(await fontResponse.arrayBuffer()));
    downloadBlob(bytes as BlobPart, name + '.pdf', 'application/pdf');
}
