import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata={title:'Necessity — Research explorer',description:'Explore markets, ETFs, world events, societal indicators and collectables. Inspect the sources and historical evidence behind each estimate.',icons:{icon:'/favicon.svg',shortcut:'/favicon.svg'}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>;}
