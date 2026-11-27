import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata={title:'Necessity — Markets and world events',description:'Explore a forecast for a market or a world event, the reasons behind it, and how often earlier forecasts held up.',icons:{icon:'/favicon.svg',shortcut:'/favicon.svg'}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>;}
