import Workspace from './workspace';
import { interestSelection } from './ui/market-interests';

export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
    const {field,branch}=await searchParams;
    const selection=interestSelection(field,branch);
    return <Workspace initialField={selection.field} initialBranch={selection.branch}/>;
}
