export function buildSimulacraBuffs(root?:string, catalog?:unknown, build?:unknown):void;
export function buildMultypeSources(root?:string, build?:unknown):void;
export function writeRuntimeJson(target:string, value:unknown):void;
export function buildRuntimeData(dataRoot?:string):Array<{locale:string;dataset:string;source:number;runtime:number}>;
