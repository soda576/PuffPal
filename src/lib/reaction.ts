import { needsComfort } from './reply-mode';
import type { Expression } from './pet-catalog';

type Response = {
  face: Expression;
  pose: 'nod'|'nodsoft'|'bow'|'lift'|'jump'|'ack';
  duration: number;
  subdued: boolean;
};

// Stage cues only. Never turn a guess from the text into a saved mood.
export function responseFor(text:string, quiet:boolean, gentle:boolean):Response {
  if (/别问|别追问|不想听建议|不想说话|静静|只想说说|只想吐槽|只听|生气|气死|好烦|愤怒|火大/.test(text))
    return {face:'neutral',pose:'ack',duration:450,subdued:true};
  if (/紧张|担心|害怕|慌了|焦虑|压力|不安|放心不下/.test(text))
    return {face:'focused',pose:'nodsoft',duration:600,subdued:true};
  if (needsComfort(text) || /难过|伤心|失落|崩溃|不(?:太|怎么|是很)?开心|高兴不起来|没(?:有|能)?(?:通过|考上|做到|好消息)|没过|想哭|委屈|不太好|失败|拒绝了|绝望|撑不住|不想活|自残|自杀/.test(text))
    return {face:'worried',pose:'bow',duration:1400,subdued:true};
  if (gentle || /累了|好累|太累|很累|有点累|疲惫|睡不着|失眠|好困|晚安|想休息/.test(text))
    return {face:'calm',pose:'nodsoft',duration:600,subdued:true};
  if (/好开心|真开心|太开心|通过[了啦]|太好了|好消息|做到了|考上了|成功了|好高兴|太棒了|哈哈哈/.test(text) && !/[?？吗]|听说|如果|假如|希望|没什么|并非|不是|不算|没能|不能|并没|一点也不|一点都不/.test(text))
    return quiet ? {face:'happy',pose:'lift',duration:450,subdued:false}
      : {face:'excited',pose:'jump',duration:840,subdued:false};
  if (/谢谢|多亏|感谢|抱抱|喜欢你/.test(text))
    return {face:quiet?'shy':'happy',pose:'nodsoft',duration:600,subdued:false};
  if (/怎么选|纠结|拿不准|你觉得|好奇|为什么|是不是真的/.test(text))
    return {face:quiet?'focused':'curious',pose:'lift',duration:450,subdued:false};
  return quiet ? {face:'neutral',pose:'nodsoft',duration:600,subdued:false}
    : {face:'neutral',pose:'nod',duration:700,subdued:false};
}
