import {escapeHTML as esc} from './calendar-model.js';

// A column scale with headroom above the tallest column or the target, rounded to a clean step.
export function chartMax(values,target=0){
 const top=Math.max(target||0,...values)*1.1;
 if(!(top>0))return 0;
 const step=10**Math.floor(Math.log10(top))/2;
 return Math.ceil(top/step)*step;
}

// One series of columns from a zero baseline, in one validated colour (--chart-series), so there is
// no legend. Only the selected column carries its value; every column has the same tooltip on hover
// and keyboard focus, and an accessible label. A dashed target line carries its own name and number.
// columns: [{axis, value, mark, tip, detail, aria, selected}]; table: {head:[], rows:[[]]} for the table view.
export function columnChartHTML({title,subtitle,columns,target,targetLabel,table}){
 const max=chartMax(columns.map(column=>column.value),target),height=value=>max?Math.min(100,value/max*100):0;
 const bars=columns.map(column=>`<div class="column-chart-col${column.selected?' is-selected':''}" tabindex="0" role="img" aria-label="${esc(column.aria)}" data-tip="${esc(column.tip)}" data-detail="${esc(column.detail)}">${column.selected&&column.value>0?`<span class="column-chart-value" style="bottom:${height(column.value)}%">${esc(column.mark)}</span>`:''}<span class="column-chart-bar" style="height:${height(column.value)}%"></span></div>`).join('');
 const targetLine=target?`<div class="column-chart-target" style="bottom:${height(target)}%"><span>${esc(targetLabel)}</span></div>`:'';
 const axis=columns.map(column=>`<span${column.selected?' class="is-selected"':''}>${esc(column.axis)}</span>`).join('');
 const tableView=table?`<details class="column-chart-table"><summary>Show as table</summary><table><thead><tr>${table.head.map(cell=>`<th scope="col">${esc(cell)}</th>`).join('')}</tr></thead><tbody>${table.rows.map(([first,...rest])=>`<tr><th scope="row">${esc(first)}</th>${rest.map(cell=>`<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`:'';
 return `<figure class="column-chart"><figcaption><strong>${esc(title)}</strong><span>${esc(subtitle)}</span></figcaption>`+
  `<div class="column-chart-plot" style="--columns:${columns.length}">${targetLine}${bars}<div class="column-chart-tip" hidden><strong></strong><span></span></div></div>`+
  `<div class="column-chart-axis" style="--columns:${columns.length}" aria-hidden="true">${axis}</div>${tableView}</figure>`;
}

// The column slot is the hit target, not just the bar. The tooltip sits beside the column, inside
// the plot, so it never covers the bar or the caption.
export function installColumnChartTips(root){
 const show=column=>{
  const tip=column.parentElement.querySelector('.column-chart-tip');if(!tip)return;
  tip.querySelector('strong').textContent=column.dataset.tip;tip.querySelector('span').textContent=column.dataset.detail;
  tip.hidden=false;
  const plot=column.parentElement.getBoundingClientRect(),box=column.getBoundingClientRect();
  const right=box.right-plot.left+6,left=box.left-plot.left-tip.offsetWidth-6;
  tip.style.left=(right+tip.offsetWidth<=plot.width||left<0?Math.min(right,plot.width-tip.offsetWidth):left)+'px';
 };
 const hide=()=>{for(const tip of root.querySelectorAll('.column-chart-tip'))tip.hidden=true;};
 root.addEventListener('pointerover',event=>{const column=event.target.closest?.('.column-chart-col');if(column)show(column);});
 root.addEventListener('pointerleave',hide);
 root.addEventListener('focusin',event=>{const column=event.target.closest?.('.column-chart-col');if(column)show(column);});
 root.addEventListener('focusout',hide);
}
