import { dayKey } from './app-time';
import { calendarPeriod } from './calendar-intent';
import type { Pet } from './db';
import type { Pref } from './memory';
import { ageEvidence, ageQuestion, tokens, recallKey, recallMatcher, subjectFollowup, walking, fruits, fear } from './recall';

// Distinguish the fact requested from an incidental setting or a shared verb.
// These constraints apply to both retrieval paths, including high cosine similarities.
const invitation=/面试.{0,3}(?:机会|邀请)|拿到.{0,6}面试/;
const transport=/骑|开车|地铁|公交|巴士|单车|步行|打车|坐.{0,5}车|车上|车里|火车|动车|高铁|搭乘|飞机|航班/;
const facets: [RegExp, RegExp][] = [
  [/坐哪(?:儿|里|个位置|边|来着|[啊呢？?。]|$)/, /坐|座位|位子|靠窗|靠门|前排|后排/],
  [/面积|多少平(?:方)?/, /面积|[零一二三四五六七八九十百千万\d]平|㎡|m²/],
  [/哪一?层|几楼/, /层|[零一二两三四五六七八九十\d]楼|顶楼|楼上|楼下/],
  [/做完|(?:画|写|读|拍)完(?:了)?[没吗么]|完成了[没吗么]/, /(?:做|画|写|读|拍)完|已经做[好过]|做好了|搞定|完成|结束|完工|没做|没弄完|还差|还在做/],
  [/哪.{0,3}(?:学校|大学|院校).{0,3}毕业|毕业于哪|毕业院校/, /毕业|母校|读的.{2,8}(?:学校|大学|学院)/],
  [/成绩|考了?多少分|得分/, /成绩|得分|分数|满分|及格|[\d零一二两三四五六七八九十百]+分(?!钟)|第.{1,4}名/],
  [/带(?:了|上|着|的)?(?:什么|啥|哪些)(?!礼物|礼品|伴手礼)/, /(?:^|我|出门|一般|平时|通常|习惯|准备|打算|[时爱要都总会常还没得，])带(?!领|队|我)|带[上着了]|忘(?:记)?带|随身|背着|装进|揣着/],
  [/礼物|礼品|伴手礼/, /礼物|礼品|伴手礼|[买送带寄].{0,4}给|给.{1,7}[买送带寄]/],
  [/谁(?:帮|替|给)我拍|(?:照片|合照|相片).{0,5}谁拍/, /(?:给我|帮我|替我|为我|帮忙|负责)拍|摄影[师者]|拍摄者|是.{1,6}拍的/],
  [/谁(?:帮|替|给)我写/, /(?:给我|帮我|替我|为我|帮忙|负责)写|代笔/],
  [/(?:什么|哪[款台个部])相机/, /单反|微单|胶片机|佳能|索尼|尼康|富士|手机|相机型号|相机.{0,8}[a-z0-9]|[用拿].{1,10}相机/i],
  [/(?:喜欢|爱|常)拍(?:什么|啥)/, /(?:喜欢|爱|常)(?:在.{1,8})?拍/],
  [/报(?:名)?了(?:什么|哪|啥)/, /报名|报(?:了|过|的)|报考/],
  [/(?:车票|机票|门票).{0,6}(?:买|订).{0,4}(?:没|吗|了)/, /买|购|订|预售|抢|售罄/],
  [/哪条街/, /街|大道|巷|路(?:口|边|旁|附近|[零一二三四五六七八九十\d]+号)/],
  [/哪条路/, /[\u3400-\u9fff]{1,8}(?:路(?!上|灯|牌|线|径)|街|大道|巷|石阶|台阶|步道)/],
  [/甜点|甜品/, /甜点|甜品|蛋糕|布丁|冰淇淋|提拉米苏|慕斯|泡芙/],
  [/已经送给|送出去了[吗没]/, /送了|送完|送出|送到|送给.{1,10}了|收到|送达|还没送|没能送/],
  [/负责哪|分工|哪些家务/, /负责|分工|担任|家务|管理/],
  [/给谁做|给谁写|给谁画/, /给|替|送|为|面向/],
  [/开店了|开业了/, /开店|开业|营业|开了.{1,5}店/],
  [/最拿手|最擅长|做得最好|做的最好/, /拿手|最擅长|做得最好|做的最好/],
  [/种了(?:点|些)?什么|种的什么/, /种了|种的|种着|种植|盆|栽/],
  [/最爱听|爱听谁|喜欢听|常听/, /爱听|喜欢|常听|经常听|偏爱/],
  [/谁的歌/, /歌|唱|乐队|音乐|专辑/],
  [/软件|工具名/, /软件|客户端|应用|app|[a-z]{3,}/i],
  [/返程|回程/, /返程|返航|回程|回来|回去/],
  [/获奖|得奖|拿.{0,3}奖|夺冠|入围/, /获奖|得奖|拿.{0,3}奖|夺冠|入围|等奖|金奖|银奖|铜奖|落选|没中|未获/],
  [/(?:几点|什么时候).{0,3}(?:开门|开馆|开张)|(?:开门|开馆)时间/, /开门|开馆|开张|起营业|开始营业|营业时间|开放时间/],
  [/房间号|房号/, /房间号|房号|\d+号?房|房间是\d/],
  [/在看什么|正在读什么/, /在看|在读|读着|阅读|翻看/],
  [/作家|作者是谁/, /作家|作者|写的|著者|笔名/],
  [/集合点|在哪.{0,2}集合/, /集合|碰头|会合|汇合/],
  [/几点(?:钟)?(?:见|碰头)/, /见面|碰头|约好|约在|会面/],
  [/几点.*(?:关门|闭馆|打烊)|什么时候(?:结束|收摊|关门|闭馆|打烊)/, /关门|闭馆|打烊|收摊|结束|营业时间|开放时间/],
  [/转正|晋升|升职/, /转正|晋升|升职/],
  [/学会|掌握/, /学会|掌握|学成|学了|学过/],
  [/坏了吗|坏掉|损坏|修好|修了没/, /坏|故障|修理|修好|修复|维修|弄好|正常/],
  [/归还|还给谁|还(?!是|有|记|剩).{0,5}了(?:吗|没|么)/, /归还|退回|还给|还回|还了|没还|未还|收回|拿回/],
  [/(?:给|让).{1,8}看过(?:了)?[吗没么]/, /看过|看了|给.{1,8}看[了完]|没(?:有)?给.{1,8}看|审阅/],
  [/(?:落|丢)(?:在|到)?哪[里儿]?/, /落在|丢在|丢了|遗失|遗留|忘在|找回/],
  [/复试|复面|二面/, /复试|复面|二面/],
  [/哪家(?:公司|企业)|什么公司|哪个单位|(?:公司|企业|单位)(?:的名字)?是哪/, /(?:公司|企业|单位)(?:名|是|叫|为)|在.{2,12}(?:公司|实习|上班|工作)|就职于|供职于/],
  [/考试.{0,7}(?:哪天|哪一?天|几号|何时|什么时候)|哪天.{0,4}考试/, /考试|期末考|期中考|考期|考场/],
  [/谁(?:执导|拍的|导演)|导演是谁/, /导演|执导|拍的|拍了/],
  [/管什么|负责(?:做|干)?什么|具体[做干]什么|[做干]什么工作|职业|职责/, /负责(?!人)|管理|担任|主[管持]|工作是|做的是|职业|从事|是.{1,8}(?:师|员|医生|经理)/],
  [/岗位|职位|投的什么|投了什么/, /岗|职位|投了|投的|申请.{0,10}实习|应聘/],
  [/扮演|演的|演谁|哪个角色/, /扮演|饰演|出演|角色|演的|演一|演了|我演/],
  [/副(?:社长|班长|队长|组长|会长|主任|院长|校长)/, /副(?:社长|班长|队长|组长|会长|主任|院长|校长)/],
  [/(?:放|收|摆|藏)(?:到|在)?哪(?!天|种)/, /存|备份|放|摆|收(?!到)|藏|装进|塞进|搁|挂|在.{1,12}[里上中下内边]/],
  [/哪本书|哪一本书/, /书|小说|著作|散文|诗集|《/],
  [/谁写的|作者|谁创作|谁执笔/, /作者|著者|创作|执笔|写的|写了|来信来自|著[。 ，]/],
  [/学号|工号|证件号|工位号|卡号/, /学号|工号|证件号|工位号|卡号/],
  [/通过.{0,8}了?吗|(?:考试|面试|复试|答辩).{0,4}过了[吗没]/, /通过|过了|没过|成功|失败|淘汰|合格|录用|录取|落选|进了/],
  [invitation, /邀请|通知|约|收到|拿到|安排|失败|拒[了绝]/],
  [/哪些?意见|什么(?:意见|建议|反馈)/, /意见|建议|反馈|评价|评语|提议|提醒|批评|指出/],
  [/签收|收到.{0,6}了没/, /签收|收到|取件|取了|派送/],
  [/写了?什么(?:字|内容)?[呀呢啊来着？?]*$/, /写了|写着|(?<!手)写的|打算写|要写|准备写|写上|写过|内容|上面是|字是/],
  [/(?:有多大|多宽|多高|多重)[啊呀呢？?]*$/, /岁|年龄|年纪|高|宽|重|尺寸|面积|容量|大小|米|斤|公斤|寸|\d/],
  [/吃到|吃过.{0,8}(?:吗|没)/, /吃到|吃过|吃了|没吃|尝到|尝过/],
  [/(?:成活|活了|活着).{0,4}(?:吗|没)/, /活|枯|死|蔫|发芽|长出/],
  [/录用|录取|offer|聘用/i, /录用|录取|offer|聘用|落选|被拒|没过|淘汰/i],
  [/考场/, /考场|考试地点|考点|在.{1,10}(?:考试|参加.{1,8}考)/],
  [/想.{0,6}问(?:对方|面试官|老师)|打算问|准备问/, /问|咨询|请教/],
  [/谁.{0,2}教|谁授课/, /跟.{1,8}学|老师|教授|教练|导师|授课|教我/],
  [/早餐|早饭/, /早餐|早饭|早上.{0,12}[吃喝]/], [/午饭|午餐/, /午饭|午餐|中午.{0,14}[吃喝]/],
  [/不喜欢吃|不爱吃|讨厌吃|不吃|吃不惯/, /不喜欢|不爱|吃不惯|讨厌|不吃/],
  [/甜度|多甜|几分糖|甜不甜/, /糖|甜/],
  [/睡哪.{0,2}铺|哪个铺|床位/, /床位|睡.{0,8}铺|铺.{0,6}睡|我(?:住|是|在)[上下]铺/],
  [/跟.{1,6}吃什么|和.{1,6}吃什么/, /吃|餐|饭|做顿|做菜|烧烤|火锅/],
  [/什么.*好消息|收到.*消息/, /收到|通知|邀请|消息|结果|公布/],
  [/备份|存在哪|存哪/, /备份|存|硬盘|网盘|云盘|相册/],
  [/(?:房租|租金|薪水|工资|月薪|时薪|年薪|预算|费用|价格|定价).{0,5}(?:多少|几块|几元)/, /[\d零一二两三四五六七八九十百千万]+(?:元|块|百|千|万|k|w)|\d{2,}|[¥￥]/i],
  [/多少钱|价格|定价|单价|花费|预算|多贵|费用|多少元|花了多少|工资|薪水|月薪|时薪|年薪|房租|租金/, /元|块钱|￥|¥|价格|定价|单价|预算|花费|费用|工资|薪水|月薪|时薪|年薪|房租|租金|\d块/],
  [/叫(?:什么|啥)|(?:起|取)(?:的|了|个|了个)?(?:什么)?名(?!单|次|额)|名字|姓名|怎么称呼/, /叫|喊我|部门(?:是|为)|取名|起名|[姓名猫狗书店艺组队剧校网小]名|名[为字称]|昵称|外号|称呼|称为|合租|一起租|菜场|市场|住在?.{2,12}(?:店|馆|民宿)/],
  [/借给.{0,10}(?:什么|啥)|(?:什么|啥).{0,5}借给/, /借/],
  [/坐在?哪(?:里|儿|个位置|[？?]|$)|坐什么位置|坐的座位|哪.{0,3}座位|坐.{1,6}哪个位置/, /靠窗|靠走[廊道]|靠过道|座位|坐位|坐(?!车|地铁|公交)|第.{1,3}排/],
  [/哪家(?:店|民宿|酒店|旅馆|宾馆)/, /名字|叫|位于|坐落|住在|订了|附近/],
  [/住在哪|住哪里|住址/, /住|家在|住址|地址|房子|公寓/],
  [/哪年|哪一年|出生年份/, /[一二零〇\d]{4}年|[0-9]{2}年(?:出生|生)/],
  [/车牌/, /车牌|[\u3400-\u9fff][A-Z][\dA-Z]{5,}/i],
  [/几路(?:车|公交)/, /[零一二两三四五六七八九十百\d]+路/],
  [/多长(?!时间|时[长间])/, /长度|公里|米|公分|厘米|英寸|小时|分钟|钟头/],
  [/多远|距离多长/, /距离|公里|千米|[零一二两三四五六七八九十百千万\d](?:里|米)/],
  [/尺码|鞋码|尺寸|多大码|几码|多少码/, /尺码|鞋码|尺寸|[零一二两三四五六七八九十\d]码|\b(?:x*[sl]|m)\b/i],
  [/材质|布料|面料/, /材质|材料|面料|布料|制[品成]|做的[。！,， ]|金属|陶瓷|棉|塑料|玻璃|不锈钢|木质|硅胶|合金|涤纶|真丝|亚麻|木[头板材制]|[松榆橡榉杉梨枫胡桃]木/],
  [/哪一?个平台|什么平台/, /平台|网站|客户端|App|发布|上传|上架|发在|投到|更新/i],
  [/什么声音|什么声响/, /声音|声响|响声|音效|音乐|声[。！]$/],
  [/多长时间|多久|时长|(?:多少|几)分钟|(?:多少|几)小时|几个小时/, /分钟|小时|钟头|[半\d一二两三四五六七八九十]个?[年月天周秒]|时长/],
  [/容量|多少[Gg]|多大内存/, /容量|内存|[0-9]\s*[KMGT]B?/i],
  [/排名|排第几|第几名|名次/, /排名|名次|第.{1,6}名|榜首|排在/],
  [/截止|最晚|交付日期|限期/, /最迟|最晚|截止|期限|[月日号周].{0,5}(?:前|交)|due/i],
  [/什么音乐|哪种音乐|什么歌|什么曲风/, /音乐|曲|歌|摇滚|民谣|爵士|流行|古典/],
  [/哪个站|哪个车站|哪一站|哪个站台/, /站|车场|码头|检查点|打卡点|中转点/],
  [/飞机是哪一?班|哪(?:趟|班|路)(?:列车|车|火车|航班|飞机|公交|地铁)|车次|航班号/, /车次|航班|[a-z]*[0-9]{2,}|[一二三四五六七八九十]+路/i],
  [/比分|几比几/, /比分|[0-9一二三四五六七八九十零]+(?:比|[:：-])[0-9一二三四五六七八九十零]+/],
  [/姓什么|什么姓/, /姓|名叫|全名|叫[\u3400-\u9fff]{2,4}/],
  [/配速|每公里(?:要|花|用|是)/, /配速|每公里|\d分.{1,3}秒/],
  [/倍数|多少倍/, /倍数|[一二两三四五六七八九十百\d]倍|\d[x×]\d/i],
  [/周几|星期几|礼拜几/, /(?:周|星期|礼拜)[一二三四五六七天日末1-7]/],
  [/品牌|牌子|型号/, /品牌|牌子|型号|[\u3400-\u9fff]牌|[a-z]{2,}/i],
  [/编号|号码(?!布)|单号|号牌/, /编号|号码|单号|号牌|[a-z]*\d{2,}/i],
  [/哪一?条线|几号线/, /[\d一二三四五六七八九十]+号线|[\u3400-\u9fff]{2,}线/],
  [/哪家店|哪儿买(?!菜)|哪里买(?!菜)|在哪里买(?!菜)/, /店|市场|商城|超市|网购|便利店|[从在].{1,10}(?:买|订|批发)/],
  [/(?:送|借|交|分|发|寄)(?:给|给了|了)?谁/, /[送借交分发寄](?:给|了)|收[下到]/],
  [/谁(?:给我)?送|送(?:了|给)我/, /送|赠|寄给我|收到/],
  [/(?:最常点|点了|爱点)(?:什么|哪一?道)菜/, /点.{0,5}菜|最常点|爱点|招牌菜|拿手|擅长/],
  [/(?:什么时间|几点|什么时候|哪天|几号).{0,4}(?:下课|散会|闭幕)|(?:下课|散会|闭幕).{0,4}(?:时间|几点|什么时候|哪天|几号)/, /下课|散会|闭幕|结束|上到/],
  [/哪站下车|哪里下车|在哪下车/, /下车|下地铁|下公交|站下|出站/],
  [/多快|跑.{0,3}多久/, /速度|配速|[秒分]|每小时|公里|时速/],
  [/谁给(?:我的|的)|谁送的/, /给(?:我|的)|送|赠|寄|收到/],
  [/海拔/, /海拔|[千百十万零一二两三四五六七八九\d]米/],
  [/中午.{0,5}(?:吃|喝)|午[饭餐]/, /中午|午[饭餐]/],
  [/谁买的|谁.{0,4}买了/, /买|购|订了/],
  [/给我(?:寄|发|送|买)/, /给我(?:寄|发|送|买)|(?:寄|发|送|买)给我|我(?:收到|刚?拿到)/],
  [/原(?:来|先|本)(?:是|定|在)|最早定/, /原(?:来|先|本)|之前|起初|以前|曾经|从.{1,9}改/],
  [/学校(?:的|具体|全)?(?:叫|名)|哪所学校/, /学校|[大中小]学|学院|[中高校]名|就读于/],
  [/喜欢什么|喜欢哪种|最喜欢|最爱|最偏爱|爱吃什么/, /喜欢|最爱|爱好|偏[爱好]|爱[吃喝听]|钟爱/],
  [/(?:哪种|什么)(?:仪器|设备|测量仪器|工具)/, /设备|器|仪|工具|用.{0,14}计|装置/],
  [/几点|钟点|营业时间|开放时间/, /[0-9一二两三四五六七八九十]点|\d[：:]\d|钟点|营业时间|开放时间/],
  [ageQuestion, ageEvidence],
  [/体重|多重|多少斤/, /重|斤|公斤|千克|kg/i],
  [/身高|多高/, /高|厘米|公分|米|cm/i],
  [/几次|多频繁|频率/, /次|频率|每天|每晚|每周|每个月|经常/],
  [/在哪(?:里|儿|.{0,3}(?:做|参加|上课|上[？?]))|地点在哪/, /在(?![^，。]{1,6}时)|位于|地点|去|住|沿|放(?!映)|挂|附近|集市|市场|从.{1,16}(?:买|借|租|拿)|借自|存|备份/],
  [/喜欢的花(?:是|叫|[？?])|喜欢(?:哪种|什么)花(?!茶|纹)/, /花|玫瑰|牡丹|芍药|百合|郁金香|茉莉|绣球|向日葵/],
  [/水果|鲜果/, fruits],
  [/(?:最怕|害怕)(?:什么|啥)/, fear],
  [/蔬菜|青菜/, /蔬菜|青菜|青椒|香菜|白菜|西红柿|番茄|土豆|黄瓜|豆角|西兰花|萝卜|菠菜|芹菜|生菜|茄子|辣椒/],
  [/海鲜/, /海鲜|虾|螃蟹|生蚝|海鱼|三文鱼/],
  [/饮料|饮品|什么喝的|喝(?:的)?(?:什么|啥)(?!茶|咖啡)/, /喝|饮料|饮品|咖啡|拿铁|美式|可可|奶茶|茶|牛奶|果汁|豆浆|汽水|气泡水/],
  [/喝.{0,4}茶|哪种茶/, /茶|普洱|大红袍|龙井/],
  [/(?:喝|常点).{0,4}咖啡(?!店|馆)|咖啡.{0,6}(?:点什么|选什么|爱喝)/, /咖啡(?!店|馆|厅|机|杯|壶)|拿铁|美式|卡布奇诺/],
  [/过敏|忌口|不能吃/, /过敏|忌口|不能吃/],
  [/电脑|笔记本型号/, /电脑|笔记本|MacBook|ThinkPad/i],
  [/手机|手机型号/, /手机|iPhone|安卓/i],
  [/品种/, /品种|金毛|柯基|泰迪|牧羊犬|拉布拉多|柴犬|边牧|布偶|英短|美短|狸花|田园/],
  [/(?:和谁|跟谁|同谁|与谁).{0,6}(?:见面|碰头|约会|约好|一起)|谁陪我/, /跟|约|见面|一起|碰头|陪同|陪我|独自|单独|一个人|和.{1,8}(?:去|在)/],
  [/坐(?:的|了|的是)?什么车|交通工具|乘什么|怎么(?:去|到|过去|回去)/, transport],
  [/生日|出生日期|哪天出生/, /生日|出生|生于/],
  [/生日.{0,5}(?:哪天|几月|几号|哪一日|哪一天|什么时候)/, /生日(?!礼物|蛋糕|礼品|贺卡)|出生|生于|月.{1,3}[日号]/],
  [/^(?:我|我的)?(?:老家|家乡)(?:是在?|在)?哪/, /(?:老家|家乡)(?:是|在|位于)|人氏|籍贯|家在/],
  [/老家|籍贯|哪里人|什么地方人|家乡|来自哪里/, /老家|家乡|来自|人氏|籍贯|是.{1,6}人|家在/],
  [/专业|读什么系|学什么的/, /专业|系|学的|学的是|主修|读的是/],
  [/什么颜色|哪种颜色|喜欢的颜色|最爱的颜色/, /色|[红绿黄蓝紫黑白橙粉灰](?:$|[。，！]|的|笔|衣|帽|鞋|卡|灯|纸|裙|车|[红绿黄蓝紫黑白橙粉灰]相间)|偏爱.{0,2}[红绿黄蓝紫黑白]/],
  [/散步|遛弯|走走|溜达/, walking],
  [/跑步|晨跑|夜跑|一起跑(?!步)/, /跑步|晨跑|夜跑|跑完|一起跑|跑.{0,6}(?:米|公里|圈)/],
  [/舍友|室友/, /舍友|室友|同寝/],
  [/小?猫/, /猫/], [/狗|犬/, /狗|犬/],
];
const relations=[/女朋友|女友/,/男朋友|男友/,/对象/,/妈妈|母亲|我妈/,/爸爸|父亲|我爸/,/哥哥|我哥/,/姐姐|我姐/,/妹妹|我妹/,/弟弟|我弟/,
  /外婆|姥姥/,/外公|姥爷/,/爷爷|祖父/,/奶奶|祖母(?!绿)/,/搭档/,/师姐/,/师兄/,/同桌/,/同事/,/老师|导师/,/闺蜜/,/表姐/,/表哥/,/表妹/,/表弟/,/室友|舍友|同寝/];
const parallel = /(?:和|以及|还有|跟|与)(?=(?:我的?(?:妈妈|爸爸|哥哥|弟弟|朋友|同学|舍友|室友)?|最|常|平时|喜欢的?|爱的?|偏爱的?|通常)*(?:颜色|水果|饮料|饮品|专业|生日|过敏|老家|年纪|年龄|小名|绰号|昵称|节目|自习|散步|喝|吃|叫))/u;

// Only volunteered, present-tense situations should bring up an old habit.
// Keep place names intact: "书店" alone does not identify a particular shop.
const venue=/[\u3400-\u9fffA-Za-z0-9]{0,10}?(?:图书馆|自习室|书店|咖啡店|操场|体育馆|健身房|食堂|游泳馆|电影院|公园|球场)/;
function placeIn(s:string) {
  const part=s.split(/(?:时常|经常|每次|平时|每天|习惯|喜欢|总是|回到|走进|坐进|来到|跑到|去|进|来|到|在|逛)(?:了|着)?/);
  return part.map(p=>p.match(venue)?.[0]).find(Boolean);
}
function petAtHome(s:string) {
  const tail=s.replace(/^(?:我|用户)(?:家里?的?|的|(?=养))|^家里的?/,'');
  if (tail===s) return;
  return tail.match(/^(?:养(?:的|了)?|有)?(?:这|那|一)?只?(?:(?:名?叫做?|名为)[\u3400-\u9fffA-Za-z0-9]{1,12}的)?(?:小|宠物)?(猫|狗)(?!粮|砂|咖|舍|窝|玩具|罐头|碗|咪咖|猫头|狗头)/u)?.[1];
}
const personalRoutine=/每[天次周晚]|总会|总要|常常|经常|喜欢|习惯|平时|偏爱|最爱|一般|往往/;
const otherPerson=/朋友|同学|同事|邻居|同伴|家人|别人|室友|舍友|搭档|同桌|同寝|老师|(?:^|[^吉其])他|她/;
const normalizePlace=(s:string)=>s.replaceAll('咖啡馆','咖啡店');

const seating=/座位|位子|坐(?!车|地铁|公交)|靠窗|靠墙|窗边/;
// A short stop at the same venue does not make a usual seat relevant.
function settlingIn(text:string,place:string) {
  const [before,after]=text.split(place);
  if (/想去|会去|要去|明天|准备去|打算|改天/.test(before) ||
      /没进|不坐|不自习|不看书|不学习|不待|没打算|志愿者|教(?:孩子|别人|同学|小朋友)|就走|出来了|离开|已经走|回(?:家|寝室|宿舍)|去别处/.test(after)) return false;
  return /^[了啦啊呀呢哦哎咯喽～\s，,！!。]*$/.test(after) ||
    /我又来了|自习|读书|看书|复习|学习|写(?:一?份|点)?(?:论文|作业|报告)|备考|找(?:座|位)|坐下/.test(after);
}

export function familiarNote(text:string, notes:Pref[], petId:string, prior:string[]) {
  const now=normalizePlace(text.replace(/^.*(?:换个?话题|说点别的)[，,。\s]*/,''));
  const clauses=now.split(/[，,。！!]/).filter(s=>s.length>2);
  const start=clauses.find(s=>/^我/.test(s) && placeIn(s)) || clauses[0] || '';
  const animal=petAtHome(start);
  const place=placeIn(start);
  if ((!animal && !/^(?:我|刚|又|今天|这次|现在|这会|刚才|终于|晚上|早上|下午|中午|到|来|回到|去了|在|正)/.test(start) && !(place && /我又来了/.test(now))) ||
      otherPerson.test(start) || relations.some(re=>re.test(start)) ||
      /不再|没去|不去|不来|没来|没到|不喜欢|不爱|不叫|戒了|如果|要是|假如|路过|经过|旁边|附近|门口|闭馆|关门|不进|视频|新闻|听说|据说|官网|关于|游戏|应用|改名|改叫|改成|改喝|更正|记住|记一下|换(?:一?个|换|了)|[走跑]丢|生病|看病|不舒服|不吃东西|医院|医生|去世|不在了/.test(now)) return;
  const terms=tokens(start);
  const used=tokens(prior.filter(q=>!otherPerson.test(q)).map(normalizePlace).join(' '));
  let best:Pref|undefined, top=0;
  for (const note of notes) {
    const s=normalizePlace(note.content);
    if (note.pending_message_id || note.kind==='event' || note.due_at || otherPerson.test(s) || relations.some(re=>re.test(s)) ||
        /过敏|忌口|恐惧|生病|手术|失眠|焦虑|抑郁|害怕|密码|电话|住址|已经不|不再|以前|曾经/.test(s)) continue;
    if (animal) {
      if (petAtHome(s)!==animal || !/(?:叫(?:做|作)?|名字是|取名为?)[\u3400-\u9fffA-Za-z0-9]{1,12}[。！!]?$/u.test(s)) continue;
      if ((best && best.content!==note.content) || prior.some(q=>petAtHome(q)===animal)) return;
      best=note;
      continue;
    }
    if (!personalRoutine.test(s) || petAtHome(s) || !/^(?:我|用户|每|平时|习惯|总|最|喜欢|偏爱|经常|去|在)/.test(s)) continue;
    const where=placeIn(s);
    if (where && where!==place) continue;
    if (seating.test(s) && (!where || !settlingIn(now,where))) continue;
    const activity=s.match(/跑步|打球|游泳|画画|弹琴|散步|写日记/)?.[0];
    if (activity && !start.includes(activity)) continue;
    const hits=[...tokens(s)].filter(w=>terms.has(w) && !used.has(w) && !/^(?:每次|每天|一般|总会|习惯|又去|来到|刚到|最近|出门|开始|终于|晚上|早上|下午|中午)$/.test(w));
    if (!hits.length) continue;
    if (!where && hits.length===1 && /[馆场店站院楼室校城园]/.test(s.charAt(s.indexOf(hits[0])+hits[0].length))) continue;
    const score=hits.length+(note.pet_id===petId ? .5 : 0);
    if (score>top) {best=note;top=score;}
  }
  return best;
}

function clauses(text:string) {
  if (!/什么|啥|多少|哪个|谁|哪|几|吗|分别|记得|[?？]/.test(text)) return [text];
  // A comparison has two subjects. Reserve a result for each, even if the shared predicate is identical.
  const both=text.match(/^我(?:和|跟|与)(?:我)?(.{2,6}?)((?:在|的).{1,12})?分别(.+)$/);
  if (both && relations.some(re=>re.test(both[1]))) {
    const ask=(both[2]||'')+both[3];
    return ['我'+ask,both[1]+ask];
  }
  const parts=text.replace(/^(?:我想问|我有|有)?[一二两三四五六几](?:个问题|件事)[，,:：]\s*/,'')
    .replace(/[，,]你(?:都|还)?(?:知道|记得)(?:吗|么)[？?。]*$/,'').replace(/[，,](?=分别|各自)/g,'').split(/[，,、；;？?]+/).map(s=>s.trim().replace(/^第[一二三四五六](?=我|你|是)/,'')).filter(Boolean);
  const split=parts.length>1 && parts.every(s=>/什么|啥|多少|哪|几|谁|吗|多久|多长|多大|多重|多高|多远|多甜|干嘛|叫|地点|路线|分别|怎么|呢$/.test(s));
  return (split ? parts : [text]).flatMap((part,i)=>{
    if (i) part=subjectFollowup(part,[{content:parts[i-1]}]) || part;
    if (i && /^我(?!们)/.test(parts[i-1]) && /^(?:最常点|最爱点|最爱吃|最喜欢)/.test(part)) part='我'+part;
    if (i && /呢$/.test(part) && /叫什么|叫啥/.test(parts[i-1]) && !/什么|哪|几|谁/.test(part))
      part=part.slice(0,-1)+'叫什么';
    if (i && /喜欢哪种[呢呀啊？?]*$/.test(part)) {
      const subject=parts[i-1].match(/(?:哪种|什么)(颜色|饮料|水果|运动|音乐|口味)/)?.[1];
      if (subject) part=part.replace('哪种','哪种'+subject);
    }
    if (i && /[他她]/.test(part)) {
      const subject=relations.map(re=>parts[i-1].match(re)?.[0]).filter(Boolean);
      if (subject.length===1) part=part.replace(/(?<!其)[他她](?!们)/,subject[0]!);
    }
    // In “昨天跟小云说过的生日和颜色”, the second half inherits both the source and the day.
    const source=part.match(/^(.{0,20}?(?:提过|说过|讲过|聊过|提到|告诉过)的?)/)?.[1];
    const subject=source || part.match(/^(我(?:的)?(?:妈妈|爸爸|哥哥|弟弟|朋友|同学|舍友|室友)?)/)?.[1] || '';
    return part.split(parallel).map((q,i)=>i && !/^(?:我|跟|和|昨|今天|前天|上周)/.test(q)?subject+q:q);
  }).filter(Boolean).slice(0,6);
}

function clause(text:string, available:Pref[], pets:Pet[], antecedent='') {
  const recalling=/聊|(?<!小)说|(?<!演)讲(?!座)|告诉|提[过到了]|谈[过了的]|记下/.test(text);
  const names=recalling ? pets.filter(p=>text.includes(p.name) && (
    ['跟','和','向','找','告诉','告诉过','对','问','给'].some(word=>text.includes(word+p.name)) ||
    ['说','讲','告诉','提过','跟你','和你','跟我','和我','聊','听我','听到我'].some(word=>text.includes(p.name+word))
  )) : [];
  const range=recalling ? calendarPeriod(text) : undefined;
  // Do not let an action verb stand in for the object whose outcome is being checked.
  const completed=/了[没吗么]|什么时候(?:拿|取得|完成|成功)|(?:已经|完成了|成功了|实现了|通过了|交了|送出|送到|做完|去过|吃到).{0,9}[么吗没？?]/.test(text);
  const subjectText=completed ? text.replace(/已经|完成|寄出|送出|送到|做完|交完|通过|成功|实现/g,'') : text;
  const match=recallMatcher(antecedent ? antecedent+'\n'+subjectText : subjectText);
  // "昨天我和朵朵聊了什么" can use all records in scope. "读书会聊了什么"
  // asks for one topic, even when the user also mentions a date or a partner.
  const context=names.reduce((s,p)=>s.replaceAll(p.name,'你'),text);
  const recap=/(?:聊|说|提|谈|讲|告诉)(?:起|到)?过?了?你?(?:点儿?|些|的|的是)?(?:(?:事情?|内容|话题)[是有])?(?:什么|啥|哪些)(?:事情?|话题|内容)?(?:来着|了)?[吗嘛呢呀啊吧？?。！!\s]*$/u.exec(context);
  const prefix=recap && context.slice(0,recap.index).replace(/(?:可以|能|请)?告诉我|请问|你知道|记不记得|还记得|记得|之前|以前|最近|上次|过去|听到?我|[你我们在都跟和向对给找曾经\s]/g,'');
  const past=recap && (/[了过的]/.test(recap[0]) || !!range && range.end<dayKey());
  const broad=match.broad || (!!past && (!prefix || !!range && /^[\d年月日天号份个周星期礼拜末一二两三四五六七八九十今昨前上本这早晚夜午.\/-]+$/.test(prefix)))
    || (names.length>0 && /(?:告诉(?:过)?|跟|和|向)你(?:什么|啥|哪些事)(?:了|吗|来着)?[？?。！!]*$/.test(context));
  // Numeric questions need evidence carrying the requested unit, not simply a similar noun.
  const unit=text.match(/(?<!哪)(?:多少|几)(?:个)?(公里|公斤|厘米|毫升|千克|年|秒|盆|勺|分(?!糖|钟)|个(?!小时|钟头)|[字度件张页章集封栋箱份盏朵块亩道条斤天套双本周次杯瓶袋节局米颗支只寸人层枚辆升部台])(?![前后])/u)?.[1];
  const measure=unit && !broad && !range && !/哪里|哪儿|哪个地方|什么时候|谁|怎么样|怎么去|用什么/.test(text) ? new RegExp('(?<![第0-9零一二两三四五六七八九十百千万])[0-9半零一二两三四五六七八九十百千万]+(?:多|个|来)?'+unit) : undefined;
  const asksDay=!recalling && /哪天|哪一天|几号(?!线)|什么时候(?:开始|开[幕市]|举行|举办|买|拿|去|发|上|交|考|毕业|参加|出发|面试|复试)|(?:考试?|面试|复试|比赛).{0,6}什么时候/.test(text);
  // A company name or course is part of the question, even if another note matches the event exactly.
  const entity=text.match(/(?:^|收到|拿到|参加|申请|我被|我考|来自)([\u3400-\u9fffA-Za-z]{2,10}?)(?:的(?:面试|复试|录用|录取|考场)|(?:期末|期中)?考试|(?:录用|录取)[了我])/)?.[1]
    ?.replace(/^.*(?:收到|拿到|参加|申请|我被|我考|来自|记不记得|记得|知道|听说|还记着|想问|说说)/,'').replace(/^(?:我的|我|这次|上次|准备|关于|之前|昨天|上回|期末|期中|的)+/,'');
  const specific=entity && entity.length>1 && !/什么|[谁哪几去在有了]|全部|所有|时候|时间|模拟|上周|下周|提醒|最后|明天|第一/.test(entity);
  const duty=text.match(/负责(整理|[发写买拿画拍送看收卖])(?:什么|啥|哪些)/)?.[1];
  const eventName=text.match(/([^的，。？]{2,8})活动的?(?:集合点|开始时间|地点)/)?.[1];
  const exam=text.match(/期中|期末/)?.[0];
  const club=text.match(/(团|队|协会|社团)(?:的名字|的名称|叫(?:什么|啥)|名叫)/)?.[1];
  const contest=text.match(/([\u3400-\u9fff]{2})比赛/)?.[1];
  const race=text.match(/([零一二三四五六七八九十百千万\d]+米)(?=跑|成绩|比赛|的?用时|花了)/)?.[1];
  const naming=/(?:想给(?![^，。]{0,22}(?:取|起)(?:了|过|什么))|帮.{0,6}|取个|起个|应该|该|假如|如果|假设).{0,28}(?:取|起).{0,4}名|(?:取个|起个|取一个|起一个).{0,3}名/.test(text);
  const afterExam=/考试结束|考完|考后/.test(text);
  const destination=/哪(?:一?条线|班|趟)|几号线/.test(text)
    ? text.match(/(?:去|到)([\u3400-\u9fff]{2,10}?)(?:要|坐|搭|乘|是|的|[?？。]|$)/)?.[1]?.replace(/(?:单位|公司)?上班$|单位$/,'') : undefined;
  const borrowed=text.match(/([\u3400-\u9fff]{2})(?:是)?从哪[里儿]借/iu)?.[1];
  const object=text.match(/(?:那|这)(?:一)?[床台把件条辆块只张双](.{2,8}?)(?:打包|搬家|放哪|装在|收在|放在|藏在|收哪)/)?.[1];
  const container=text.match(/哪(?:一?个|只|口)?([盒箱袋柜包])(?:子|里|内|中|[啊呀呢？?。]|$)/)?.[1];
  const where=/在哪儿|在哪里|在哪[？?]|去哪[里儿]|(?:地点|地方).{0,4}哪/.test(text);
  const ordinal=text.match(/第[一二三四五六七八九十\d]+/)?.[0];
  const required=facets.filter(([query])=>query.test(text)).map(([,value])=>value);
  // A task assignment or plan does not establish its outcome.
  const result=text.match(/([写装画做拍找修订买交])(?:好|到|完)(?=.{0,10}(?:了[吗么没]|了吗|没有|没[？?]|了[？?]))/)?.[1];
  if (result) required.push(new RegExp(result+'(?:好|到|完|不[好到完]|得[好到完])|没(?:有)?'+result+'|已完成|搞定|还没[有呢，。]'));
  if (/头一[次回]|最早(?!定)|第一次/.test(text)) required.push(/第[1一]|首[次个件份]|最[初早]|刚开始|头一[次回]/);
  if (ordinal && (ordinal!=='第一' || /第一(?:个|份|件)/.test(text))) required.push(/第[一二三四五六七八九十\d]|首[次个件份]|最[初早]/);
  const title=text.match(/^(?:我(?:的)?)?(店长|队长|组长|教练|老板|负责人)(?:的|最|平时|喜欢|爱)/)?.[1];
  if (title) required.push(new RegExp(title));
  if (recap && !broad) required.push(/聊|谈|讲|讨论|说|话题|内容|主题|关于/);
  // A title or metric may occur for several different organisations and events.
  const subject=text.match(/([^的，。？！]{2,16})的(?:具体)?(?:(社长|会长|店长|校长|队长|组长|负责人|领队|老板|主编)|比分|价格|编号|品牌|牌子)/);
  // An owner's name and the name of their business can be in the same sentence.
  const job=text.match(/(主人|老板|店长|主唱|吉他手|鼓手|贝斯手|键盘手|队长|组长|教练|负责人)(?:的名字)?(?:是?谁|叫(?:什么|啥)|的姓名)/)?.[1];
  const describesJob=job && new RegExp(job+'(?:的名字)?(?:是|名叫|叫|姓|为)|(?:担任|负责|是|当).{0,6}'+job);
  const shopName=/(?:店|馆|铺|民宿)(?:的)?(?:名字|叫(?:什么|啥))/.test(text);
  const named=subject?.[1].replace(/^(?:请问|你?还?记得|上次|我们队|我们|我|买|那场|那个|这个|这场|那家|这家)+/,'');
  const identifier=text.match(/([^的？?，,]{2})(?:编号|号码(?!布))/)?.[1];
  const expense=text.match(/[^\s花消免收付交缴浪]费(?!用)/u)?.[0];
  const who=relations.find(re=>re.test(context));
  // A known name at the head of a question is a subject, not a loose topical hit.
  const person=context.match(/^([\u3400-\u9fff]{2,4}?)(?:的|平时|最喜欢|最爱|爱听|喜欢|给我|负责|对(?:啥|什么)|生日|几岁|过敏)/)?.[1];
  const namedPerson=person && !who && !/[我你它他她这那哪谁]|最近|之前|昨天|现在|什么|以前|上次/.test(person)
    && available.some(p=>p.content.startsWith(person)||p.content.includes('叫'+person) || (/^[小阿老]./.test(person) && p.content.includes(person))) ? person : '';
  const ownAllergy=!who && !namedPerson && /我(?:自己|本人)?(?:的)?(?:对|有|没|不能吃|什么|过敏|忌口)/.test(context) && /过敏|忌口|不能吃/.test(context);
  const ownAge=!who && /我(?:的)?(?:今年|现在|到底|已经|到底是|究竟|满)*(?:多大|几岁|年龄|年纪)/.test(context);
  const friend=context.match(/(?:我(?:的)?)?(?:好朋友|朋友|同学|同事|室友|同桌)([\u3400-\u9fff]{2,3})(?=的|几岁|多大|喜欢|住)/)?.[1];
  const asksPartner=/^(?:请问|那|对了)?你(?:平时|自己|最|通常|一般)?(?:的|喜欢|爱吃|爱喝|常去|叫什么|多大)/.test(text.trim()) && !text.includes('我');
  const own=!who && !recalling && /我的?(?:平时|平常|一般|通常|现在)?(?:自己|负责(?!人)|实习|在.{1,12}(?:管什么|负责|具体[做干]什么|喜欢)|向.{2,10}申请|养的|名字|生日|老家|最怕|害怕|最喜欢|最爱|最常点|喜欢(?:什么|啥|的|[吃喝听看拍])|爱[吃喝听看拍])/.test(text);
  const activity=/干什么|做什么|干嘛|做啥|有什么活动|喜欢.{0,5}什么/.test(text);
  const inTransit=transport.test(text) && /(?:上|时|路上|途中)|喜欢|通常|爱做|消磨/.test(text);
  const topic=text.match(/([\u3400-\u9fff]{2,9})是(?:个|一个)?(?:什么|啥)/)?.[1]?.replace(/^我的?/,'');
  const countedObject=text.match(/(?:几|多少)(?:个|盆|箱|件|本|台|碗|杯|条|支|双|份)([\u3400-\u9fff]{2,6}?)(?:了|呢|吗|来着|[？?]|$)/)?.[1];
  const ownsObject=!who && /我(?:的)?.{1,9}(?:什么颜色|哪种颜色|[几多]少?码|多大码|什么型号)|我的.{2,10}是什么/.test(context);
  const needsOwner=own && /我养的/.test(text) ||
    !who && /我(?:的|家(?:的)?|收养的|领养的).{0,4}(?:猫|狗|犬).{0,4}(?:叫|名字)/.test(context);
  const unrelatedSeat=venue.test(context) && !broad && !seating.test(context) &&
    !/位置|座哪|哪一?排|几楼|哪个地方|哪[里儿]|习惯|平时|通常|一般|总是|偏好|喜欢|记得什么/.test(context);
  const preferenceColor=/喜欢.{0,4}颜色|爱.{0,4}颜色/.test(text);
  const plural=broad || match.preference || match.schedule || /哪些|都有什么|几种|分别|列出/.test(text);
  const today=dayKey();
  let candidates=asksPartner || naming?[]:available.filter(p=>{
    if (unrelatedSeat && personalRoutine.test(p.content) && seating.test(p.content) && venue.test(p.content)) return false;
    if (match.verb && !p.content.includes(match.verb)) return false;
    if (specific && !p.content.includes(entity)) return false;
    if (duty && !p.content.includes(duty)) return false;
    if (eventName && !/哪|这次|那次|上次|之前|那个|这个|报名|参加/.test(eventName) && !p.content.includes(eventName)) return false;
    if (exam && !p.content.includes(exam)) return false;
    if (contest && !/[的场个次项届么哪去过我有是了]|参加|报名|什么|关于|上回/.test(contest) &&
        !(p.content.includes(contest) && /赛|比拼/.test(p.content))) return false;
    if (club && !new RegExp(club+'群?(?:的?名[称字]?)?(?:叫|是|为)|叫.{1,10}的.{0,4}'+club).test(p.content)) return false;
    if (race && !p.content.includes(race)) return false;
    if (/下次|下一[场次回]/.test(text) && /上次|上回|上一[场次回]|已经|曾经/.test(p.content)) return false;
    if (object && !p.content.includes(object)) return false;
    if (borrowed && (!p.content.includes(borrowed) || !/借|租/.test(p.content))) return false;
    if (container && !p.content.includes(container)) return false;
    if (afterExam && !/考完|考试结束|考后/.test(p.content)) return false;
    if (names.length && !names.some(n=>n.id===p.pet_id)) return false;
    if (range) {
      const day=p.source_at && dayKey(p.source_at);
      if (!day || day<range.start || day>range.end) return false;
    }
    if (match.schedule) return p.kind==='event' && !!p.due_at && dayKey(p.due_at)>=today;
    if (friend && !/的是|最爱|以前|一起|最常|最不|现在|今年/.test(friend) && !p.content.includes(friend)) return false;
    if (who && !who.test(p.content)) return false;
    if (ordinal && /第[一二三四五六七八九十\d]+/.test(p.content) && !p.content.includes(ordinal)) return false;
    if (namedPerson && !p.content.includes(namedPerson)) return false;
    if (named && named.length>=2 && !/那[件张次条个本部辆]|这[件张次条个本部辆]/.test(named) && !p.content.includes(named)) return false;
    if (subject?.[2] && !p.content.includes(subject[2])) return false;
    if (describesJob && !describesJob.test(p.content)) return false;
    if (shopName && !/(?:店|馆|铺|民宿)(?:[，,]?(?:的?名[字称])?)?(?:叫|名叫|是|为)|(?:店|馆|铺)名|叫.{1,12}(?:的|这家)(?:民宿|店|馆|铺)|住在?.{2,12}(?:店|馆|民宿)/.test(p.content)) return false;
    if (identifier && !/什么|哪个|一下|记得/.test(identifier) && !p.content.includes(identifier)) return false;
    if (expense && !p.content.includes(expense)) return false;
    if (measure && !measure.test(p.content)) return false;
    if (measure && countedObject && !p.content.includes(countedObject) && !/^(?:给|送|分|去|到|小时|星期|月|朋友|同学|选择|人|东西)/.test(countedObject)) return false;
    if (measure && /卖了(?:几|多少)/.test(text) && !/卖了|卖掉|卖出去|售出|成交|售完|销量/.test(p.content)) return false;
    if (destination && !p.content.includes(destination)) return false;
    if (where && /(?:定|排|约)?在(?:[周每本上下明昨今]|星期|礼拜|[零一二三四五六七八九十\d]+月)/.test(p.content) &&
        !/地点|位于|去|在.{1,8}(?:厅|楼|室|台|馆|场|房|店)/.test(p.content)) return false;
    if (asksDay && !p.due_at && !/[零一二两三四五六七八九十\d]+[月日号点]|[本这上下个每]月|[初高中大研][一二三四]|年级|周|礼拜|星期|生日|[今昨明前后]天|早晨|清晨|傍晚|晚上|[上下中]午|[寒暑]假/.test(p.content)) return false;
    if (completed && /还(?:没|未)决定|待定|再(?:决定|考虑)|仍在商量|要不要|是否要/.test(p.content) && !/最后|结果|最终|后来/.test(p.content)) return false;
    if (completed && /准备|打算|计划|希望|想(?:要|等|和|去|给|学|.{1,9}去)|预计|约在|约好|约了|答应|即将|要去/.test(p.content) &&
        !/已经|完成|成功|做完|取消|失败|没能/.test(p.content)) return false;
    if ((ownsObject || completed && !who && /我(?!们)/.test(context)) &&
        /^(?:我|用户)?的?(?:同学|朋友|同事|家人|室友|搭档|舍友|亲戚)(?!说我|告诉我|提醒我)/.test(p.content)) return false;
    if (needsOwner) {
      if (otherPerson.test(p.content) && !petAtHome(p.content)) return false;
      // A bare pet-name note can help. Meeting a named animal elsewhere doesn't establish ownership.
      const named=/(?:猫|狗|犬|宠物)名/.test(p.content) && !/(?:同学|朋友|室友|舍友|宠物店|猫咖|别人)/.test(p.content);
      if (!named && !/(?:我|用户|自己)(?:家|的|养|在养|.{0,10}(?:收养|领养)|给.{1,12}[取起](?:了?一?个?|的)名)|家里.{0,6}(?:猫|狗|犬)/.test(p.content)) return false;
    }
    if ((own || ownAllergy || ownAge || !who && /我(?:最擅长|最拿手|做得最好)/.test(text)) && relations.some(r=>r.test(p.content.slice(0,9)))) return false;
    if (!who && /^(?:我的|我养的).{1,10}(?:叫啥|叫什么)/.test(text) && /^(?:我|用户)的?/.test(p.content) && relations.some(r=>r.test(p.content.slice(0,5)))) return false;
    if (ageQuestion.test(text) && /习惯说|顺嘴|自称|常说|谎报|误以为|说成|以为自己/.test(p.content)) return false;
    if (ownAllergy && !/^(?:(?:用户|本人|我|自己)(?!(?:的)?(?:朋友|室友|同学|同事|家人|邻居|对象))|对|过敏|不能吃|忌口)/.test(p.content)) return false;
    if (ownAge && /猫|狗|犬|宠物|朋友|同学|爱人|家人|孩子|儿子|女儿/.test(p.content)) return false;
    if (own && !/我|用户|本人|自己/.test(p.content) && /^(?!现在|最近|平时|以前|之前|其实|一直)[\u3400-\u9fff]{2,3}(?:最喜欢|最爱|喜欢)/.test(p.content)) return false;
    if (preferenceColor && !/喜欢|偏爱|最爱|偏好/.test(p.content)) return false;
    if (activity && transport.test(p.content) && !/骑车|骑行|单车/.test(text+p.content)) {
      if (!inTransit || !/途中|上[一常看听读玩刷写想]|时|路上|喜欢|习惯|总会|常常/.test(p.content)) return false;
    }
    return required.every(re=>re.test(p.content));
  });
  if (/为什么|为啥|什么原因/.test(text)) {
    const causes=candidates.filter(p=>match.score(p.content)>0 && /因为|为了|原因|所以|担心|怕|不想|由于|避免|导致|受不了|缘故/.test(p.content));
    if (causes.length) candidates=causes;
  }
  if (/最(?:害怕|怕)(?:什么|啥)/.test(text)) {
    const explicit=candidates.filter(p=>/最(?:害怕|怕|担心|恐惧|畏惧)/.test(p.content));
    if (explicit.length) candidates=explicit;
  }
  // An appointment is weaker evidence than an actual invitation or rejection.
  if (invitation.test(text)) {
    const direct=candidates.filter(p=>/面试|复试|复面/.test(p.content) && /通知|邀请|收到|拒[绝了]|没拿到/.test(p.content));
    if (direct.length) candidates=direct;
  }
  const counted=text.match(/^([\u3400-\u9fff])有?(?:几|多少)/)?.[1];
  const definition=topic && candidates.some(n=>n.content.includes(topic+'是'));
  const lexical=candidates.map(p=>{
    const general=broad || (match.preference && (p.kind==='preference' || /喜欢|爱好|偏爱/.test(p.content)));
    const countMatch=measure && counted && p.content.includes(counted);
    const direct=match.score(p.content);
    const score=match.schedule ? 8 : Math.max(direct,match.score(p.topic)*.85,countMatch || object?1:0)+
      (definition && p.content.includes(topic+'是')?3:0)+(where && /沿|位于|在(?!乎|意|做|想|[^，。]{1,6}时)|地点/.test(p.content) && direct>0 ? 1 : 0);
    return {p,score:score || (general ? .1 : 0)};
  }).filter(x=>x.score>0);
  const semantic=!broad && !measure && !/多少钱|价格|费用|预算|排名|容量|截止/.test(text) && !match.schedule && !match.preference && candidates.length>0 &&
    text.length>=5 && text.length<=300 && /我|记得|谁最先|谁第一个|平时|以前|上次|之前|通常|当时|提过|习惯|那(?:次|场|家|段|张|趟|本|只|条)/.test(text);
  return {text,candidates,lexical,semantic,schedule:match.schedule,plural};
}

export function planRecall(question:string,previous:string,available:Pref[],pets:Pet[]) {
  return clauses(question).flatMap((q,i,parts)=>{
    // In “哪里跳绳，每次跳多久” only the subject carries over, not the location constraint.
    const verb=q.match(/^每(?:次|趟|回)(.)(?=多远|多久|多长|多少|几)/)?.[1];
    const omitted=i>0 && /^(?:现在|又|后来|最后)?(?:放|收|摆|藏)(?:在|到)?哪/.test(q);
    const result=clause(q,available,pets,omitted || (verb && parts[i-1]?.includes(verb)) ? parts[i-1] : '');
    if (result.lexical.length) return result;
    if (previous) return clause(previous+'\n'+q,available,pets);
    // Bridge only an explicit, unique relationship in visible notes. The proof
    // of that relationship must travel with the answer, including in previews.
    const contact=q.match(/^(?:我的?)?(室友|舍友|搭档|同桌|闺蜜)(?=最爱|最喜欢|喜欢|对什么|对啥|的生日)/);
    if (!contact) return result;
    const people=new Map<string,Pref>();
    const relation=new RegExp('(?:^|[，。；]|我|我的|用户|用户的)'+contact[1]+'(名叫|叫|是)?([\\u3400-\\u9fff]{2,3}?)(?:负责|担任|[，。；]|$)');
    for (const p of available) {
      const hit=p.content.match(relation);
      if (!hit || !hit[1] && !/负责|担任/.test(hit[0])) continue;
      if (!people.has(hit[2])) people.set(hit[2],p);
    }
    if (people.size!==1) return result;
    const [[name,link]]=people;
    const resolved=clause(name+q.slice(contact[0].length),available.filter(p=>p.content.includes(name)),pets);
    if (!resolved.lexical.length) return result;
    return [resolved,{...result,semantic:false,candidates:[link],lexical:[{p:link,score:1}]}];
  });
}

export type Plan = ReturnType<typeof planRecall>;
export type Similarities = Map<string,Map<string,number>>;

export function rankRecall(plan:Plan, vectors?:Similarities, limit=6) {
  let byMeaning=false, reranked=false;
  const ranked=plan.map(({text,lexical,candidates,schedule,plural})=>{
    const scores=vectors?.get(text);
    const ranked=lexical.map(({p,score})=>({p,score:score+(scores?.get(p.code)||0)*1.5}));
    if (scores?.size) {
      const best=candidates.map(p=>({p,score:scores.get(p.code)||0})).sort((a,b)=>b.score-a.score);
      const [one,two]=best;
      const confident=one && one.score>=.60 && one.score-(two?.score||0)>=.055;
      // A lone overlapping bigram should not block a strong, unambiguous paraphrase.
      if (confident && (!ranked.length || (!plural && lexical.every(r=>r.score<1.5)))) {
        if (!ranked.some(r=>r.p.code===one.p.code)) byMeaning=true;
        else if (ranked.length>1) reranked=true;
        ranked.splice(0,ranked.length,one);
      }
      else if (ranked.length>1) reranked=true;
    }
    ranked.sort((a,b)=>b.score-a.score ||
      (schedule && a.p.due_at && b.p.due_at ? a.p.due_at-b.p.due_at : 0) ||
      (b.p.manual||0)-(a.p.manual||0) || b.p.updated_at-a.p.updated_at || b.p.confidence-a.p.confidence);
    // A specific question does not need every note with one shared word.
    // Keep close ties and leave lists, date recaps and multi-valued requests intact.
    if (!plural && ranked.length>1) return ranked.filter(r=>r.score>=ranked[0].score*.85);
    return ranked;
  });
  // Reserve the first slot of each clause before adding lower-ranked evidence.
  const unique=new Map<string,Pref>();
  for (let i=0;unique.size<limit && ranked.some(list=>i<list.length);i++) {
    for (const hits of ranked) {
      const p=hits[i]?.p;
      if (!p) continue;
      const key=(p.due_at||0)+':'+recallKey(p.content);
      if (!unique.has(key)) unique.set(key,p);
      if (unique.size>=limit) break;
    }
  }
  const prefs=[...unique.values()];
  const method=!prefs.length?'none':reranked || (byMeaning && plan.some(q=>q.lexical.length)) ? 'hybrid':byMeaning?'semantic':'lexical';
  return {prefs,method};
}
