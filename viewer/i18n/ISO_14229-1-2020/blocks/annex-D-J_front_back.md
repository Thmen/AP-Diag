@@ I#1 6b8b0146
**安全访问状态图**

@@ I.1#1 e6a097c0
本附录旨在基于一个带有状态转换条件和动作定义的状态图，描述 ECU 中 SecurityAccess 服务的处理。该定义以下列各项为基础：

@@ I.1#2 efd8a9b0
— 使用析取范式，以便在各状态之间及状态内部只定义单一的状态转换。

@@ I.1#3 dedf91f9
— “析取范式”的定义：“如果一个语句是由一个或多个析取项构成的析取式（一串 OR），且每个析取项都是由一个或多个文字构成的合取式（AND），则该语句为析取范式”。

@@ I.2#1 cc2bef3d
图 I.1 以图形方式描述了 SecurityAccess 处理的状态图。图中的数字引用状态转换条件以及转换时要执行的动作。

@@ I.2#4 63ed5680
(A) 所有安全等级均已锁定。无活动 seed。

@@ I.2#5 12a58a06
(B) 所有安全等级均已锁定。seed 已发送，等待 key。

@@ I.2#6 27a92beb
(C) 一个安全等级已解锁。无活动 seed。

@@ I.2#7 d9034d69
(D) 一个安全等级已解锁。seed 已发送，等待 key。

@@ I.2#8 86434c1b
1 至 10　状态转换，见表 I.2

@@ I.2#10 711a854e
该状态图考虑到，一般的会话处理是在会话管理层内的适当位置完成的（见 ISO 14229-2），因此状态图中不予考虑。

@@ I.2#11 cc324a26
状态转换定义使用了若干可按车辆制造商专用要求设置的参数。对 Delay\_Timer 和 Att\_Cnt 参数的支持是可选的，由车辆制造商决定。一般而言，对于较长的 seed/key 长度（例如 16 字节及以上），支持这些参数就不再那么重要。

@@ I.2#12 d00de889
表 I.1 规定了状态转换——参数。

@@ I.2#14 43205902
<table><tr><td rowspan=1 colspan=1>名称</td><td rowspan=1 colspan=1>描述</td></tr><tr><td rowspan=1 colspan=1>Delay_Timer</td><td rowspan=1 colspan=1>如果支持，该值表示两次安全访问尝试之间所需的最短时间。此外，是否在每次上电/启动时都启用该延时定时器，由车辆制造商专门规定。<br>标准用例中延时时间为固定值，但对于客户专用用例，也可以采用可变值（例如，在错误访问尝试次数存储于非易失性存储器中的情况下，该值取决于错误访问尝试的次数）。<br>注：服务器可选择为每个安全等级分别实现一个定时器，也可对所有级别使用同一个定时器。</td></tr><tr><td rowspan=1 colspan=1>Att_Cnt_Limit</td><td rowspan=1 colspan=1>如果支持，该值表示在插入延时时间（Start_Delay）之前允许的错误安全访问尝试次数。</td></tr><tr><td rowspan=1 colspan=1>Att_Cnt</td><td rowspan=1 colspan=1>在支持 Att_Cnt_Limit 时，该变量记录错误访问尝试次数的当前值。实现时，每个安全等级都需要一个单独的计数器。服务器可选择为各安全等级设置相同或不同的限值。<br>Att_Cnt 应针对给定的 SubFunction 实现。</td></tr><tr><td rowspan=1 colspan=1>Static_Seed</td><td rowspan=1 colspan=1>该参数为布尔值：true 表示存储 seed，并在满足表 I.2 所列特定条件时，在对 seed 请求的肯定响应中重复使用该 seed；false 表示每次收到新的 seed 请求时都使用随机 seed。如果不支持 Delay_Timer 和 Att_Cnt，则应始终使用随机 seed。</td></tr><tr><td rowspan=1 colspan=1>Xx</td><td rowspan=1 colspan=1>表示服务器收到的上一个 requestSeed securityAccessType。</td></tr><tr><td rowspan=1 colspan=1>Yy</td><td rowspan=1 colspan=1>表示服务器当前收到的 sendKey securityAccessType。</td></tr><tr><td rowspan=1 colspan=2>图例：<br>AND、OR：逻辑运算<br>斜体：可选，客户专用<br>“==”：等于（比较运算符）<br>“=”：赋值运算符<br>“&lt;&gt;”：不等于<br>“&lt;”：小于<br>“&gt;”：大于<br>“+”：数学加法<br>“-”：数学减法<br>“++”：自增运算符（variable++ 等同于 variable = variable + 1）<br>表 I.2 给出了状态转换定义的完整集合。</td></tr></table>

@@ I.2#16 9e3726b2
<table><tr><td colspan="1" rowspan="1">序号</td><td colspan="2" rowspan="1">运算</td><td colspan="1" rowspan="1">条件</td><td colspan="1" rowspan="1">动作</td></tr><tr><td colspan="1" rowspan="1">1</td><td colspan="1" rowspan="1"></td><td colspan="1" rowspan="1"></td><td colspan="1" rowspan="1">ECU 应用程序启动/重新启动（例如 ECU 复位、电源循环、钥匙循环、休眠→唤醒转换等）</td><td colspan="1" rowspan="1">初始化 Att_Cnt（如适用）。<br>启动 Delay_Timer<sup>a</sup>（如启动时需要）。</td></tr><tr><td colspan="1" rowspan="4">2</td><td colspan="1" rowspan="4"></td><td colspan="1" rowspan="4">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess requestSeed</td><td colspan="1" rowspan="4">为所请求的 securityAccessType 生成并存储 Seed（如果在当前 ECU 操作周期内尚未生成并存储）。<br>保存 SubFunction：xx = securityAccessType。<br>对 requestSeed 请求发送 SecurityAccess 肯定响应，其中的 Seed 作为所请求 securityAccessType 的活动 seed。</td></tr><tr><td colspan="1" rowspan="1">消息长度正确<sup>b</sup></td></tr><tr><td colspan="1" rowspan="1">可选前提条件已满足</td></tr><tr><td colspan="1" rowspan="1">延时已到期（如适用）</td></tr><tr><td colspan="1" rowspan="4">3</td><td colspan="1" rowspan="4"></td><td colspan="1" rowspan="4">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess sendKey</td><td colspan="1" rowspan="4">对 SubFunction xx 置 Att_Cnt = 0（如适用）。<br>将 Att_Cnt 存入非易失性存储器（如适用）。<br>解锁 SubFunction xx 对应的安全等级。<br>如果 Static_Seed = True，则清除为 SubFunction xx 生成的 seed。<br>对 sendKey 请求发送 SecurityAccess 肯定响应。</td></tr><tr><td colspan="1" rowspan="1">SubFunction：yy == xx+1<sup>c</sup></td></tr><tr><td colspan="1" rowspan="1">消息长度正确</td></tr><tr><td colspan="1" rowspan="1">Key 正确</td></tr><tr><td colspan="1" rowspan="12">4</td><td colspan="1" rowspan="12">OR</td><td colspan="1" rowspan="2">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess requestSeed</td><td colspan="1" rowspan="2">发送否定响应 NRC 13₁₆。</td></tr><tr><td colspan="1" rowspan="1">消息长度错误</td></tr><tr><td colspan="1" rowspan="1"></td><td colspan="1" rowspan="1">收到 SecurityAccess sendKey</td><td colspan="1" rowspan="1">发送否定响应 NRC 24₁₆。</td></tr><tr><td colspan="1" rowspan="3">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess requestSeed</td><td colspan="1" rowspan="3">发送否定响应 NRC 22₁₆。</td></tr><tr><td colspan="1" rowspan="1">消息长度正确</td></tr><tr><td colspan="1" rowspan="1">可选前提条件未满足<sup>d</sup></td></tr><tr><td colspan="1" rowspan="4">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess requestSeed</td><td colspan="1" rowspan="4">发送否定响应 NRC 37₁₆。</td></tr><tr><td colspan="1" rowspan="1">消息长度正确</td></tr><tr><td colspan="1" rowspan="1">延时未到期（如适用）</td></tr><tr><td colspan="1" rowspan="1">可选前提条件已满足</td></tr><tr><td colspan="1" rowspan="1"></td><td colspan="1" rowspan="1">按照通用否定响应处理（见 8.7），SecurityAccess 请求产生通用否定响应码（例如最小长度、SubFunction 是否支持）。</td><td colspan="1" rowspan="1">发送 8.7 中定义的否定响应码。</td></tr><tr><td colspan="1" rowspan="1"></td><td colspan="1" rowspan="1">SubFunction xx 的延时定时器到期。</td><td colspan="1" rowspan="1">对 SubFunction xx 置 Att_Cnt = 0。<br>将 Att_Cnt 存入非易失性存储器（如适用）。</td></tr><tr><td colspan="1" rowspan="8">5</td><td colspan="1" rowspan="8">OR</td><td colspan="1" rowspan="2">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess requestSeed</td><td colspan="1" rowspan="2">生成新的 seed，并发送携带该新 seed 的 SecurityAccess 肯定响应，该 seed 对应所请求的 securityAccessType。<br>保存 SubFunction：xx = securityAccessType。</td></tr><tr><td colspan="1" rowspan="1">Static_Seed == False</td></tr><tr><td colspan="1" rowspan="3">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess requestSeed</td><td colspan="1" rowspan="3">发送 SecurityAccess 肯定响应，携带所请求 securityAccessType 已存储的活动 seed。<br>保存 SubFunction：xx = securityAccessType。</td></tr><tr><td colspan="1" rowspan="1">Static_Seed == True</td></tr><tr><td colspan="1" rowspan="1">所请求的 securityAccessType 有已存储的活动 seed。</td></tr><tr><td colspan="1" rowspan="3">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess requestSeed</td><td colspan="1" rowspan="3">为所请求的 securityAccessType 生成并存储 Seed（如果在当前 ECU 操作周期内尚未生成并存储）。<br>保存 SubFunction：xx = securityAccessType。<br>对 requestSeed 请求发送 SecurityAccess 肯定响应，其中的 Seed 作为所请求 securityAccessType 的活动 seed。</td></tr><tr><td colspan="1" rowspan="1">Static_Seed == True</td></tr><tr><td colspan="1" rowspan="1">所请求的 securityAccessType 没有已存储的活动 seed（securityAccessType 与之前不同）。</td></tr><tr><td colspan="1" rowspan="1">6</td><td colspan="1" rowspan="1"></td><td colspan="1" rowspan="1"></td><td colspan="1" rowspan="1">DiagnosticSessionControl 被接受，或发生会话超时。</td><td colspan="1" rowspan="1">启动相应的诊断会话。<br>锁定 ECU。</td></tr><tr><td colspan="1" rowspan="14">7</td><td colspan="1" rowspan="14">OR</td><td colspan="1" rowspan="2">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess requestSeed</td><td colspan="1" rowspan="2">发送否定响应 NRC 13₁₆。</td></tr><tr><td colspan="1" rowspan="1">消息长度错误</td></tr><tr><td colspan="1" rowspan="1"></td><td colspan="1" rowspan="1">收到 SecurityAccess sendKey</td><td colspan="1" rowspan="1">发送否定响应 NRC 24₁₆。</td></tr><tr><td colspan="1" rowspan="3">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess requestSeed</td><td colspan="1" rowspan="3">发送否定响应 NRC 22₁₆。</td></tr><tr><td colspan="1" rowspan="1">消息长度正确</td></tr><tr><td colspan="1" rowspan="1">可选前提条件未满足<sup>d</sup></td></tr><tr><td colspan="1" rowspan="4">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess requestSeed</td><td colspan="1" rowspan="4">发送否定响应 NRC 37₁₆。</td></tr><tr><td colspan="1" rowspan="1">消息长度正确</td></tr><tr><td colspan="1" rowspan="1">延时未到期（如适用）</td></tr><tr><td colspan="1" rowspan="1">可选前提条件已满足</td></tr><tr><td colspan="1" rowspan="2">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess requestSeed</td><td colspan="1" rowspan="2">发送 seed 为零的 SecurityAccess 肯定响应<sup>e</sup>。</td></tr><tr><td colspan="1" rowspan="1">所请求的级别已解锁</td></tr><tr><td colspan="1" rowspan="1"></td><td colspan="1" rowspan="1">按照通用否定响应处理（见 8.7），SecurityAccess 请求产生通用否定响应码（例如最小长度、SubFunction 是否支持）。</td><td colspan="1" rowspan="1">发送 8.7 中定义的否定响应码。</td></tr><tr><td colspan="1" rowspan="1"></td><td colspan="1" rowspan="1">SubFunction xx 的延时定时器到期。</td><td colspan="1" rowspan="1">对 SubFunction xx 置 Att_Cnt = 0。<br>将 Att_Cnt 存入非易失性存储器（如适用）。</td></tr><tr><td colspan="1" rowspan="5">8</td><td colspan="1" rowspan="5"></td><td colspan="1" rowspan="5">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess requestSeed</td><td colspan="1" rowspan="5">为所请求的 securityAccessType 生成并存储 Seed（如果在当前 ECU 操作周期内尚未生成并存储）。<br>保存 SubFunction：xx = securityAccessType。<br>对 requestSeed 请求发送 SecurityAccess 肯定响应，其中的 Seed 作为所请求 securityAccessType 的活动 seed。</td></tr><tr><td colspan="1" rowspan="1">所请求的级别未解锁</td></tr><tr><td colspan="1" rowspan="1">消息长度正确</td></tr><tr><td colspan="1" rowspan="1">可选前提条件已满足</td></tr><tr><td colspan="1" rowspan="1">延时已到期（如适用）</td></tr><tr><td colspan="1" rowspan="19">9</td><td colspan="1" rowspan="19">OR</td><td colspan="1" rowspan="5">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess sendKey</td><td colspan="1" rowspan="5">对 SubFunction xx 执行 Att_Cnt++（如适用）<sup>f</sup>。<br>将 Att_Cnt 存入非易失性存储器（如适用）。<br>发送否定响应 NRC 35₁₆。</td></tr><tr><td colspan="1" rowspan="1">SubFunction：yy == xx+1</td></tr><tr><td colspan="1" rowspan="1">消息长度正确</td></tr><tr><td colspan="1" rowspan="1">Key 错误</td></tr><tr><td colspan="1" rowspan="1">(Att_Cnt+1) &lt; Att_Cnt_Limit（如适用）</td></tr><tr><td colspan="1" rowspan="5">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess sendKey</td><td colspan="1" rowspan="5">对 SubFunction xx 置 Att_Cnt = Att_Cnt_Limit（如适用）。<br>启动 SubFunction xx 的 Delay_Timer（如适用）。<br>将 Att_Cnt 存入非易失性存储器（如适用）。<br>发送否定响应 NRC 36₁₆。</td></tr><tr><td colspan="1" rowspan="1">SubFunction：yy == xx+1</td></tr><tr><td colspan="1" rowspan="1">消息长度正确</td></tr><tr><td colspan="1" rowspan="1">Key 错误</td></tr><tr><td colspan="1" rowspan="1">(Att_Cnt+1) &gt;= Att_Cnt_Limit</td></tr><tr><td colspan="1" rowspan="2">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess sendKey</td><td colspan="1" rowspan="2">发送否定响应 NRC 24₁₆。<br>将 Att_Cnt 存入非易失性存储器。</td></tr><tr><td colspan="1" rowspan="1">SubFunction：yy &lt;&gt; xx+1</td></tr><tr><td colspan="1" rowspan="3">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess sendKey</td><td colspan="1" rowspan="3">发送否定响应 NRC 13₁₆。<br>将 Att_Cnt 存入非易失性存储器。</td></tr><tr><td colspan="1" rowspan="1">SubFunction：yy == xx+1</td></tr><tr><td colspan="1" rowspan="1">消息长度错误</td></tr><tr><td colspan="1" rowspan="1">AND</td><td colspan="1" rowspan="1">DiagnosticSessionControl 被接受，或发生会话超时。</td><td colspan="1" rowspan="1">启动相应的诊断会话。</td></tr><tr><td colspan="1" rowspan="1"></td><td colspan="1" rowspan="1">按照通用否定响应处理（见 8.7），SecurityAccess 请求产生通用否定响应码（例如最小长度、SubFunction 是否支持）。</td><td colspan="1" rowspan="1">发送 8.7 中定义的否定响应码。</td></tr><tr><td colspan="1" rowspan="2">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess requestSeed</td><td colspan="1" rowspan="2">发送否定响应 NRC 13₁₆。</td></tr><tr><td colspan="1" rowspan="1">消息长度错误</td></tr><tr><td colspan="1" rowspan="24">10</td><td colspan="1" rowspan="24">OR</td><td colspan="1" rowspan="2">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess requestSeed</td><td colspan="1" rowspan="2">发送 seed 为零的 SecurityAccess 肯定响应<sup>g</sup>。</td></tr><tr><td colspan="1" rowspan="1">所请求的级别已解锁</td></tr><tr><td colspan="1" rowspan="4">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess sendKey</td><td colspan="1" rowspan="4">对 SubFunction xx 置 Att_Cnt = 0（如适用）。<br>将 Att_Cnt 存入非易失性存储器（如适用）。<br>锁定当前已解锁的安全等级。<br>解锁 SubFunction xx 对应的安全等级。<br>如果 Static_Seed = True，则清除为 SubFunction xx 生成的 seed。<br>对 sendKey 请求发送 SecurityAccess 肯定响应。</td></tr><tr><td colspan="1" rowspan="1">SubFunction：yy == xx+1<sup>h</sup></td></tr><tr><td colspan="1" rowspan="1">消息长度正确</td></tr><tr><td colspan="1" rowspan="1">Key 正确</td></tr><tr><td colspan="1" rowspan="5">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess sendKey</td><td colspan="1" rowspan="5">对 SubFunction xx 执行 Att_Cnt++（如适用）<sup>i</sup>。<br>将 Att_Cnt 存入非易失性存储器（如适用）。<br>发送否定响应 NRC 35₁₆。</td></tr><tr><td colspan="1" rowspan="1">SubFunction：yy == xx+1</td></tr><tr><td colspan="1" rowspan="1">消息长度正确</td></tr><tr><td colspan="1" rowspan="1">Key 错误</td></tr><tr><td colspan="1" rowspan="1">(Att_Cnt+1) &lt; Att_Cnt_Limit（如适用）</td></tr><tr><td colspan="1" rowspan="5">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess sendKey</td><td colspan="1" rowspan="5">对 SubFunction xx 置 Att_Cnt = Att_Cnt_Limit（如适用）。<br>对 SubFunction xx 置 Att_Cnt = 0++（如适用）。<br>启动 SubFunction xx 的 Delay_Timer（如适用）。<br>将 Att_Cnt 存入非易失性存储器（如适用）。<br>发送否定响应 NRC 36₁₆。</td></tr><tr><td colspan="1" rowspan="1">SubFunction：yy == xx+1</td></tr><tr><td colspan="1" rowspan="1">消息长度正确</td></tr><tr><td colspan="1" rowspan="1">Key 错误</td></tr><tr><td colspan="1" rowspan="1">(Att_Cnt+1) &gt;= Att_Cnt_Limit</td></tr><tr><td colspan="1" rowspan="2">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess sendKey</td><td colspan="1" rowspan="2">发送否定响应 NRC 24₁₆。</td></tr><tr><td colspan="1" rowspan="1">SubFunction：yy &lt;&gt; xx+1</td></tr><tr><td colspan="1" rowspan="3">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess sendKey</td><td colspan="1" rowspan="3">发送否定响应 NRC 13₁₆。</td></tr><tr><td colspan="1" rowspan="1">SubFunction：yy == xx+1</td></tr><tr><td colspan="1" rowspan="1">消息长度错误</td></tr><tr><td colspan="1" rowspan="1"></td><td colspan="1" rowspan="1">按照通用否定响应处理（见 8.7），SecurityAccess 请求产生通用否定响应码（例如最小长度、SubFunction 是否支持）。</td><td colspan="1" rowspan="1">发送 8.7 中定义的否定响应码。</td></tr><tr><td colspan="1" rowspan="2">AND</td><td colspan="1" rowspan="1">收到 SecurityAccess requestSeed</td><td colspan="1" rowspan="2">发送否定响应 NRC 13₁₆。</td></tr><tr><td colspan="1" rowspan="1">消息长度错误</td></tr><tr><td colspan="5" rowspan="1"><sup>a</sup> 默认用例中延时时间为固定值，但对于客户专用用例，在错误访问尝试次数存储于非易失性存储器中的情况下，该值也可以取决于错误访问尝试的次数。<br><sup>b</sup> 只有在评估 SubFunction 之后才能进行精确的长度检查，因为长度取决于 SubFunction（即 requestSeed 消息与 sendKey 消息的长度不同）。最小长度检查在通用服务评估过程中进行。<br><sup>c</sup> sendKey SubFunction（yy）必须是预期的 securityAccessType（已存储的活动 seed 属于对应的 requestSeed securityAccessType，即 sendKey securityAccessType – 1）。<br><sup>d</sup> 可检查客户专用的前提条件（例如本驾驶循环内已写入指纹、发动机未运行、车辆未移动）。<br><sup>e</sup> 某一安全等级一旦解锁，即使随后收到针对其他安全等级的 seed 请求，也应保持解锁状态，直至另一个新的安全等级完全解锁，或因其他原因（例如 DiagnosticSessionControl 被接受或发生会话超时）退出安全访问。<br><sup>f</sup> 每收到一个格式有效但 key 值无效的请求，错误访问尝试计数器将加 1；收到有效 key 时，该计数器将置零。将该计数器存储在非易失性存储器中可以作为客户专用用例，以便在复位后判断是否应启动延时（延时时间甚至可能取决于该计数器的值）。如果收到格式有效的 key，则应丢弃已存储的 seed。<br><sup>g</sup> 某一安全等级一旦解锁，即使随后收到针对其他安全等级的 seed 请求，也应保持解锁状态，直至另一个新的安全等级完全解锁，或因其他原因（例如收到 diagnosticSessionControl）退出安全访问。<br><sup>h</sup> sendKey SubFunction 必须是预期的访问类型（已存储的活动 seed 对应 sendKey accessType – 1）。<br><sup>i</sup> 每收到一个格式有效但 key 值无效的请求，错误访问尝试计数器将加 1；收到有效 key 时，该计数器将置零。将该计数器存储在非易失性存储器中可以作为客户专用用例，以便在复位后判断是否应启动延时（延时时间甚至可能取决于该计数器的值）。如果收到格式有效的 key，则应丢弃已存储的 seed。</td></tr></table>

@@ I.2#18 b7a6b40d
应注意：当通过多个以 OR 连接的合取式来定义状态转换、且每个合取式都配有一个动作时，一个析取式中每次只有一个合取式为真并触发状态转换，从而对所定义的某一状态转换只执行其中一个动作（例如只发送单条否定响应）。

@@ J#1 3261afff
**多客户端环境的推荐实现**

@@ J.1#1 9e912efd
本附录旨在应对日益增多的一类用例：在由单个诊断客户端（外部测试设备）和多个服务器（车内 ECU）组成的基本诊断拓扑之上，增加一个或多个车载诊断客户端，从而扩展车辆诊断拓扑。

@@ J.1#2 51814042
本文件及其中的规范性引用文件并不限制服务器可支持的诊断通信通道数量。设计此类支持多客户端处理的服务器实现时，宜考虑到存在某些规范和限制，要求某些诊断客户端以高于其他客户端的优先级得到服务，例如为满足现行的 OBD 法规要求。在这种情况下，车辆系统设计宜确保相应的服务器能够处理并行的客户端请求。

@@ J.1#3 b932cb8c
此类场景的一个示例是：内部数据记录器连接到某个服务器，与此同时，一台 OBD 扫描工具从外部连接到诊断连接器。

@@ J.1#4 e317d1c7
要么由整车设计来考虑客户端请求的这种并行处理（例如网关仲裁机制），要么由各服务器实施新的策略，将可用资源分配给不同的客户端。在服务器中，协议实现或可用资源是唯一的，每次只能由一个客户端访问。

@@ J.1#5 caff365c
本附录仅描述服务器层面的实现。选择最符合自身需求的机制，是车辆制造商的责任。

@@ J.2#1 14d78e2e
宜为每个通信参与方分配唯一的地址信息（Address Information），以便识别不同的客户端，进而据此限制功能或分配优先级。

@@ J.2#2 c5f3a15c
如果车辆制造商的设计未对某些对等协议实体使用唯一的地址信息，则本附录描述的实现不适用。在这种情况下，车辆设计宜确保所选用的多客户端处理方法满足法规要求。

@@ J.3#1 438023a0
图 J.1 给出了存在多个客户端的车辆拓扑示例。

@@ J.3#4 3bde4cd8
本文件描述的实现旨在满足图 J.1 所概括的用例。下表中标为“N/A”的所有用例场景均不在本文件的描述范围内，强烈建议避免此类场景。本附录规定的实现与设计规则无意支持超出表 J.1 所定义场景的 OBD 通信要求。

@@ J.3#6 04a96c1c
<table><tr><td rowspan=3 colspan=1>附加测试设备</td><td rowspan=1 colspan=5>使用中的测试设备</td></tr><tr><td rowspan=1 colspan=2>非车载客户端（车辆外部测试设备）</td><td rowspan=1 colspan=3>车载客户端（车辆内部测试设备）</td></tr><tr><td rowspan=1 colspan=1>OBD 扫描（工具）测试设备</td><td rowspan=1 colspan=1>OEM 维修测试设备</td><td rowspan=1 colspan=1>车载客户端 1</td><td rowspan=1 colspan=1>车载客户端 2</td><td rowspan=1 colspan=1>车载客户端 n</td></tr><tr><td rowspan=1 colspan=1>OBD 扫描（工具）测试设备</td><td rowspan=1 colspan=1>不存在</td><td rowspan=1 colspan=1>N/A</td><td rowspan=1 colspan=1>A (UC 1)</td><td rowspan=1 colspan=1>A (UC 1)</td><td rowspan=1 colspan=1>A (UC 1)</td></tr><tr><td rowspan=1 colspan=1>OEM 维修测试设备</td><td rowspan=1 colspan=1>N/A</td><td rowspan=1 colspan=1>不存在</td><td rowspan=1 colspan=1>X (UC 2)</td><td rowspan=1 colspan=1>X (UC 2)</td><td rowspan=1 colspan=1>X (UC 2)</td></tr><tr><td rowspan=1 colspan=1>车载客户端 1</td><td rowspan=1 colspan=1>T (UC 3)</td><td rowspan=1 colspan=1>X (UC 4)</td><td rowspan=1 colspan=1>不存在</td><td rowspan=1 colspan=1>X (UC 5)</td><td rowspan=1 colspan=1>X (UC 5)</td></tr><tr><td rowspan=1 colspan=1>车载客户端 2</td><td rowspan=1 colspan=1>T (UC 3)</td><td rowspan=1 colspan=1>X (UC 4)</td><td rowspan=1 colspan=1>X (UC 5)</td><td rowspan=1 colspan=1>不存在</td><td rowspan=1 colspan=1>X (UC 5)</td></tr><tr><td rowspan=1 colspan=1>…</td><td rowspan=1 colspan=1>…</td><td rowspan=1 colspan=1>…</td><td rowspan=1 colspan=1>…</td><td rowspan=1 colspan=1>…</td><td rowspan=1 colspan=1>…</td></tr><tr><td rowspan=1 colspan=1>车载客户端 n</td><td rowspan=1 colspan=1>T (UC 3)</td><td rowspan=1 colspan=1>X (UC 4)</td><td rowspan=1 colspan=1>X (UC 5)</td><td rowspan=1 colspan=1>X (UC 5)</td><td rowspan=1 colspan=1>不存在</td></tr><tr><td rowspan=1 colspan=6>T：使用中的测试设备的优先级高于附加测试工具。<br>A：附加测试设备的优先级高于使用中的测试工具。<br>X：由车辆制造商规定（优先级相同或不同）。</td></tr></table>

@@ J.3#7 308b975c
提及“使用中的测试设备”这一术语时，宜区分服务器视角和客户端视角，如下所示：

@@ J.3#8 859b0dd3
— 从服务器视角看，如果当前正在处理某个请求，或某个非默认会话处于活动状态，则认为该测试工具处于使用中；

@@ J.3#9 19f04a38
— 从客户端视角看，如果尚未收到预期的响应、P3 client 尚未到期，或某个非默认会话处于活动状态，则认为该测试工具处于使用中。

@@ J.3#10 37db719f
提及“附加测试设备”这一术语时，适用以下定义：

@@ J.3#11 cfebfe15
— 在此上下文中，如果另一工具正处于使用中（参见“使用中的测试工具”的定义），则该测试设备被视为“附加”测试设备。

@@ J.3#12 b4e3bd93
提及“OBD 扫描（工具）测试设备”这一术语时，适用以下定义：

@@ J.3#13 c7099dbd
车载诊断（OBD）法规要求乘用车以及轻型、中型和重型卡车支持依据 SAE J1978/ISO 15031-4，与非车载测试设备进行最低限度诊断信息集的通信。如果与测试设备（例如手持式扫描工具、基于 PC 的诊断计算机等）的通信无法按相应标准的规定进行，则该车辆被视为不合规。

@@ J.3#14 a820af1e
提及“OEM 维修测试设备”这一术语时，适用以下定义：

@@ J.3#15 a1e8b99b
由 OEM 指定、满足 OEM 要求并使用专有地址信息的测试设备。OEM 维修测试设备可以使用标准化部件，即在应用程序与维修工具硬件之间使用 SAE J2534 进行通信，但与车辆之间的通信使用 OEM 专有信息。

@@ J.3#16 e2ed3f1e
提及“车载客户端”这一术语时，适用以下定义：

@@ J.3#17 0999b463
— 一种 ECU，它可以至少包含诊断客户端部分，也可以包含诊断服务器部分。客户端部分具有向车内其他服务器发送诊断服务请求的功能。一个示例是远程信息处理网关，它可以集成在同时具有其他功能的 ECU 中。如果 OEM 维修工具连接到诊断连接器并向远程信息处理网关请求数据，则该网关充当服务器；但远程信息处理网关本身也充当客户端，向车内其他服务器请求数据。

@@ J.4#1 f3735374
表 J.2 旨在指导系统设计人员决定选择何种概念。

@@ J.4#2 3e9a8a93
<table><tr><td colspan="1" rowspan="1">用例编号</td><td colspan="1" rowspan="1">伪并行概念</td><td colspan="1" rowspan="1">优先级概念</td></tr><tr><td colspan="1" rowspan="2">UC 1、UC 3</td><td colspan="1" rowspan="1">优点：<br>— 两类测试设备均可得到处理，而无需中止某个协议<br>— 所有客户端都会得到服务器的告知（最坏情况为 NRC 21₁₆，通常为肯定响应）<br>— 如果 OBD 扫描（工具）测试设备客户端为永久连接（第三方工具），则 OBD 请求和非 OBD 请求可以并行处理</td><td colspan="1" rowspan="1">优点：<br>— 基于专门设定的优先级假设进行处理：OBD 的优先级高于车载客户端<br>— 无需资源管理<br>— OBD 响应具有确定的时序行为，因为正在进行的非 OBD 响应将被中止<br>— 只需一个缓冲区</td></tr><tr><td colspan="1" rowspan="1">缺点：<br>— 需要资源管理<br>— 非 OBD 请求可能被拒绝，甚至得不到响应<br>— OBD II：如果将物理 OBD CAN ID 用于 UDS，则该概念不可行</td><td colspan="1" rowspan="1">缺点：<br>— 只有在当前未处理 OBD 请求时，才能处理客户端（车载测试设备）的请求<br>— 需要使应用程序能够“终止”其他客户端正在进行的请求<br>— 如果为永久连接，车载客户端能否仍在车上采集数据，取决于请求频率</td></tr><tr><td colspan="1" rowspan="2">UC 2、UC 4、UC 5</td><td colspan="1" rowspan="1">优点：<br>— 如果默认会话处于活动状态且协议参数相同，则客户端请求按到达时间处理，无需中止某个协议<br>— 当服务器正忙于处理另一请求，或处于由另一客户端请求的非默认会话中时，通过 NRC 21₁₆ 告知客户端</td><td colspan="1" rowspan="1">优点：<br>— 基于专门设定的优先级进行处理<br>— 允许在不同客户端之间区分优先级</td></tr><tr><td colspan="1" rowspan="1">缺点：<br>— 仅当客户端不请求非默认会话时才可能并行处理<br>— 客户端完成数据检索后应始终请求默认会话</td><td colspan="1" rowspan="1">缺点：<br>— 低优先级客户端不会被告知其将得不到服务<br>— 只能通过超时（P2max 超时）检测<br>— 需要使应用程序能够“终止”其他客户端正在进行的请求</td></tr></table>

@@ J.5#0 da39a3ee
=

@@ J.5.1#1 46ec9443
在此上下文中，诊断通信协议是一组取决于地址信息（Address Information）的特定参数值的集合（例如协议缓冲区大小、会话定时、所支持的服务、安全等级）。

@@ J.5.1#2 90037b59
协议由在对等协议实体之间建立的通信路径来标识。每个对等协议实体恰好具有一个唯一的物理地址，以及 0 至 n 个功能地址（针对服务器），这些地址由相应的 N\_AI 标识。

@@ J.5.1#3 a7271a17
注 1：这意味着同一个地址不能用于不同的协议。

@@ J.5.1#4 c285ebda
注 2：按本文件的定义，在某一特定 ECU 中，任一时刻只有一个诊断会话状态和一个安全等级状态处于活动状态，并由所有活动协议共享。

@@ J.5.2#1 1c0dc526
一个协议可以拥有专属的协议资源，也可以由多个协议共享同一个协议资源。

@@ J.5.2#2 00185f16
OBD 扫描（工具）测试设备客户端地址要么具有最高优先级，要么被分配专属的协议资源，以确保能够满足法规要求。

@@ J.5.3#1 2d36b9bc
如果服务器在服务器层面实现多客户端处理，则该实现宜遵循图 J.2 所示的流程图。

@@ back:bibliography#1 e1ec5c1c
[1] ISO 4092:1988/Cor.1:1991，道路车辆——机动车辆诊断系统——词汇——技术勘误 1

@@ back:bibliography#2 46fc40e5
[2] ISO/IEC 7498-1，信息技术——开放系统互连——基本参考模型：基本模型

@@ back:bibliography#3 0be8a553
[3] ISO/IEC 7618-8:2006，识别卡——集成电路卡

@@ back:bibliography#4 b82c0a9d
[4] ISO/TR 8509:1987，信息处理系统——开放系统互连——服务约定

@@ back:bibliography#5 990d674d
[5] ISO/IEC 9798-2，IT 安全技术——实体鉴别——第 2 部分：采用认证加密的机制

@@ back:bibliography#6 3d483099
[6] ISO/IEC 9798-3，IT 安全技术——实体鉴别——第 3 部分：采用数字签名技术的机制

@@ back:bibliography#7 e6036215
[7] ISO/IEC 9798-4，信息技术——安全技术——实体鉴别——第 4 部分：采用密码校验函数的机制

@@ back:bibliography#8 f62537ba
[8] ISO/IEC 10731，信息技术——开放系统互连——基本参考模型——OSI 服务定义约定

@@ back:bibliography#9 f7f4ca2b
[9] ISO 11992-4，道路车辆——牵引车与被牵引车之间电气连接上的数字信息交换——第 4 部分：诊断

@@ back:bibliography#10 1d7437e6
[10] ISO 14229-3，道路车辆——统一诊断服务（UDS）——第 3 部分：在 CAN 上实现统一诊断服务（UDSonCAN）

@@ back:bibliography#11 4746d741
[11] ISO 14229-4，道路车辆——统一诊断服务（UDS）——第 4 部分：在 FlexRay 上实现统一诊断服务（UDSonFR）

@@ back:bibliography#12 ddf1e8fc
[12] ISO 14229-5，道路车辆——统一诊断服务（UDS）——第 5 部分：在互联网协议上实现统一诊断服务（UDSonIP）

@@ back:bibliography#13 1155459a
[13] ISO 14229-6，道路车辆——统一诊断服务（UDS）——第 6 部分：在 K 线上实现统一诊断服务（UDSonK-Line）

@@ back:bibliography#14 a95aa362
[14] ISO 14229-7，道路车辆——统一诊断服务（UDS）——第 7 部分：在局域互联网络上实现 UDS（UDSonLIN）

@@ back:bibliography#15 64dcb2ea
[15] ISO 14229-8，道路车辆——统一诊断服务（UDS）——第 8 部分：在时钟扩展外设接口上实现统一诊断服务（UDSonCXPI）

@@ back:bibliography#16 2b888dc2
[16] ISO 15031-2，道路车辆——车辆与外部设备之间排放相关诊断的通信——第 2 部分：术语、定义、缩略语和首字母缩略词指南

@@ back:bibliography#17 9dbce18e
[17] ISO 15031-6，道路车辆——车辆与外部设备之间排放相关诊断的通信——第 6 部分：诊断故障码定义

@@ back:bibliography#19 c420965b
[18] ISO 15765-4，道路车辆——基于控制器局域网的诊断通信（DoCAN）——第 4 部分：排放相关系统的要求

@@ back:bibliography#20 a7acb4ad
[19] ISO 22901-1，道路车辆——开放式诊断数据交换（ODX）——第 1 部分：数据模型规范

@@ back:bibliography#21 228e44ba
[20] ISO 26021-2，道路车辆——车载烟火装置的报废激活——第 2 部分：通信要求

@@ back:bibliography#22 ab7f9277
[21] ISO 27145-2，道路车辆——全球统一车载诊断（VOBD）通信要求的实施——第 2 部分：通用数据字典

@@ back:bibliography#23 b846947c
[22] ISO 27145-3，道路车辆——全球统一车载诊断（VOBD）通信要求的实施——第 3 部分：通用消息字典

@@ back:bibliography#24 d2c73f87
[23] SAE J1939:2011，重型车辆串行控制与通信网络——顶层文件

@@ back:bibliography#25 eb1f5d94
[24] SAE J1939-73:2010，应用层——诊断

@@ back:bibliography#26 0fe075ba
[25] ISO 10681-2，道路车辆——基于 FlexRay 的通信——第 2 部分：通信层服务

@@ back:bibliography#27 36038d16
[26] ISO 11898-1，道路车辆——控制器局域网（CAN）——第 1 部分：数据链路层和物理信令

@@ back:bibliography#28 41af6eea
[27] ISO 11898-2，道路车辆——控制器局域网（CAN）——第 2 部分：高速媒体访问单元

@@ back:bibliography#29 bbdb17f3
[28] ISO 13400-2，道路车辆——基于互联网协议的诊断通信（DoIP）——第 2 部分：传输协议与网络层服务

@@ back:bibliography#30 baf3cb12
[29] ISO 13400-3，道路车辆——基于互联网协议的诊断通信（DoIP）——第 3 部分：基于 IEEE 802.3 的有线车辆接口

@@ back:bibliography#31 83420135
[30] ISO 14230-1，道路车辆——基于 K 线的诊断通信（DoK-Line）——第 1 部分：物理层

@@ back:bibliography#32 8faa09b3
[31] ISO 14230-2，道路车辆——基于 K 线的诊断通信（DoK-Line）——第 2 部分：数据链路层

@@ back:bibliography#33 1e74d895
[32] ISO 15031-4，道路车辆——车辆与外部设备之间排放相关诊断的通信——第 4 部分：外部测试设备

@@ back:bibliography#34 effe8d4e
[33] ISO 15031-5，道路车辆——车辆与外部设备之间排放相关诊断的通信——第 5 部分：排放相关诊断服务

@@ back:bibliography#35 756c2692
[34] ISO 15765-2，道路车辆——基于控制器局域网的诊断通信（DoCAN）——第 2 部分：传输协议与网络层服务

@@ back:bibliography#36 945c6b0d
[35] ISO 16844-7，道路车辆——行车记录仪系统——第 7 部分：参数

@@ back:bibliography#37 5305efc7
[36] ISO 17458-2，道路车辆——FlexRay 通信系统——第 2 部分：数据链路层规范

@@ back:bibliography#39 b3abaa9c
[37] ISO 17458-4，道路车辆——FlexRay 通信系统——第 4 部分：电气物理层规范

@@ back:bibliography#40 7f56f5da
[38] ISO 17987-2，道路车辆——局域互联网络（LIN）——第 2 部分：传输协议与网络层服务

@@ back:bibliography#41 ed118e52
[39] ISO 17987-3，道路车辆——局域互联网络（LIN）——第 3 部分：协议规范

@@ back:bibliography#42 986a86cc
[40] ISO 17987-4，道路车辆——局域互联网络（LIN）——第 4 部分：12 V/24 V 电气物理层（EPL）规范

@@ back:bibliography#43 a21a7ce6
[41] ISO 20794-3，道路车辆——时钟扩展外设接口（CXPI）——第 3 部分：传输层与网络层

@@ back:bibliography#44 d8e0318e
[42] ISO 20794-4，道路车辆——时钟扩展外设接口（CXPI）——第 4 部分：数据链路层与物理层

@@ back:bibliography#45 222c3490
[43] ISO 26021-2，道路车辆——车载烟火装置的报废激活——第 2 部分：通信要求

@@ back:bibliography#46 c1e1b4dd
[44] ISO 27145-4，道路车辆——全球统一车载诊断（WWH-OBD）通信要求的实施——第 4 部分：车辆与测试设备之间的连接

@@ back:bibliography#47 feedfb0f
[45] IEEE 802.3，IEEE 以太网标准

@@ back:bibliography#48 7a5810b8
[46] SAE J1978，OBD II 扫描工具——等同于 ISO/DIS 15031-4（2001 年 12 月 14 日）

@@ back:bibliography#49 209ce7ae
[47] SAE J1979，电气/电子诊断测试模式

@@ back:bibliography#50 3ed5a918
[48] SAE J1979-2，合规的 OBD II 扫描工具

@@ back:bibliography#51 f8f7591e
[49] SAE J1979-DA，电气/电子诊断测试模式数字附录

@@ back:bibliography#52 4198bb81
[50] SAE J2012，诊断故障码定义

@@ back:bibliography#53 5d6a7997
[51] SAE J2534，直通式车辆编程推荐规程（2019 年 7 月起为 STABILIZED 状态）

@@ back:bibliography#54 b1c313ea
[52] ISO 15765-5，道路车辆——基于控制器局域网的诊断通信（DoCAN）——第 5 部分：连接到诊断链路连接器的车载网络规范
