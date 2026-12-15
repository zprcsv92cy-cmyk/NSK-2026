export function poolSwapData() {
 const pool={id:10,Lag:[18],Aktiv:true,Datum:'2099-12-19','Antal lag':2,'Antal matcher':4,Periodtid:1,Bytestid:20,Perioder:1,'Spelare på plan':2};
 const makeConfig=(lag,match,players)=>({id:lag*20+match,Poolspel:[10],Lagnummer:lag,Matchnummer:match,Målvakt:[9],Starttid:'12:00','Spelare på plan':[9,...players],'Antal spelare':players.length});
 const configs=[...[1,2,3,4].map(match=>makeConfig(1,match,[1,2,3,4])),makeConfig(2,2,[5,6])];
 const combinations=[[[1,2],[3,4],[1,2]],[[3,4],[1,2],[3,4]],[[1,3],[2,4],[1,3]],[[2,4],[1,3],[2,4]]];
 const shifts=combinations.flatMap((lines,m)=>lines.map((players,i)=>({id:(m+1)*100+i,Poolspel:[10],Lagnummer:1,Matchnummer:m+1,Bytenummer:i+1,Periodnummer:1,'Tid kvar':['01:00','00:40','00:20'][i],'Spelare på plan':players,Genomfört:m===0})));
 shifts.push({...shifts[3],id:501,Lagnummer:2,'Spelare på plan':[5,6]});
 return {pool,configs,shifts,lag:1};
}
