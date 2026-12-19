import AsyncStorage from '@react-native-async-storage/async-storage';
import { emptySpaces, pruneSpaces, type Spaces } from '../utils/studySpaces';

let pending = Promise.resolve();
export function updateSpaces(owner:string, change?:(data:Spaces)=>Spaces): Promise<Spaces> {
  const key = 'private-spaces.v1:' + owner;
  const operation = pending.then(async () => {
    const raw = await AsyncStorage.getItem(key);
    const data = raw ? JSON.parse(raw) as Spaces : emptySpaces();
    const next = pruneSpaces(change ? change(data) : data, Date.now());
    if (change || Object.keys(next.sessions).length !== Object.keys(data.sessions).length)
      await AsyncStorage.setItem(key,JSON.stringify(next));
    return next;
  });
  pending = operation.then(()=>{},()=>{});
  return operation;
}
export function tagSession(owner:string,id:string,time:number) {
  return updateSpaces(owner,d => d.selected ? {...d, sessions:{...d.sessions,[id]:{time,label:d.selected}}} : d);
}
