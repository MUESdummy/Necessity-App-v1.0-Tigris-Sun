import {catalogCopperScreens} from '@/lib/server/market-monitoring';
import Workspace from './workspace';
import { interestSelection } from './ui/market-interests';

export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
    const {field,branch,view}=await searchParams;
    const selection=interestSelection(field,branch);
    return <Workspace initialScreens={catalogCopperScreens(null,Date.now())} initialField={selection.field} initialBranch={selection.branch} initialView={view==='settings'||view==='previous'||view==='method'?view:'predict'}/>;
}
