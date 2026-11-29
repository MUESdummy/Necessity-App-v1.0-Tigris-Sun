import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata={title:'Necessity — Markets and world events',description:'Explore a forecast for a market or a world event, the reasons behind it, and how often earlier forecasts held up.',icons:{icon:'/favicon.svg',shortcut:'/favicon.svg'}};

// Apply the saved appearance before the page is painted, including on sign-in.
const appearance = `(() => {
    const root = document.documentElement;
    let theme = 'dark';
    try {
        const saved = localStorage.getItem('necessity-theme');
        if (saved === 'light' || saved === 'system') theme = saved;
    } catch {}
    root.dataset.theme = theme;
    const device = matchMedia('(prefers-color-scheme: dark)');
    function update() {
        const choice = root.dataset.theme;
        root.classList.toggle('dark', choice === 'dark' || (choice === 'system' && device.matches));
    }
    update();
    device.addEventListener('change', update);
})();`;

export default function RootLayout({children}:{children:React.ReactNode}){
    return <html lang="en" className="dark" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:appearance}}/></head><body>{children}</body></html>;
}
