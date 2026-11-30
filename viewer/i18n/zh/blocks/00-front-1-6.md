@@ front:introduction#1 0c3232ce
制定 ISO 14229 的目的，是为诊断系统定义与所用串行数据链路无关的通用要求。

@@ front:introduction#2 9be473d3
为此，ISO 14229 以符合 ISO/IEC 7498-1 和 ISO/IEC 10731 的开放系统互连（OSI）基本参考模型为基础，该模型将通信系统划分为七层。映射到该模型后，诊断测试设备（客户端）与电子控制单元（ECU，服务器）所使用的服务按表 1 划分为以下各层：

@@ front:introduction#3 785eb7c9
应用层（第 7 层）：本文件规定的统一诊断服务，ISO 14229-3 UDSonCAN、ISO 14229-4 UDSonFR、ISO 14229-5 UDSonIP、ISO 14229-6 UDSonK-Line、ISO 14229-7 UDSonLIN、ISO 14229-8 UDSonCXPI，其他标准，以及 ISO 27145-3 VOBD。

@@ front:introduction#4 718fbff1
— 表示层（第 6 层）：由车辆制造商规定，ISO 27145-2 VOBD。

@@ front:introduction#5 62fde27c
— 会话层服务（第 5 层）：由 ISO 14229-2 规定。

@@ front:introduction#6 aabc0ef3
— 传输层服务（第 4 层）：由 ISO 15765-2 DoCAN、ISO 10681-2 FlexRay 通信、ISO 13400-2 DoIP、ISO 17987-2 LIN、ISO 20794-3 CXPI、ISO 27145-4 VOBD 规定。

@@ front:introduction#7 845f674c
— 网络层服务（第 3 层）：由 ISO 15765-2 DoCAN、ISO 10681-2 FlexRay 通信、ISO 13400-2 DoIP、ISO 17987-2 LIN、ISO 20794-3 CXPI、ISO 27145-4 VOBD 规定。

@@ front:introduction#8 81d5e0fd
— 数据链路层（第 2 层）：由 ISO 11898-1、ISO 11898-2、ISO 17458-2、ISO 13400-3、IEEE 802.3、ISO 14230-2、ISO 17987-3 LIN、ISO 20794-4 CXPI 及其他标准、ISO 27145-4 VOBD 规定。

@@ front:introduction#9 e372bec3
物理层（第 1 层）：由 ISO 11898-1、ISO 11898-2、ISO 17458-4、ISO 13400-3、IEEE 802.3、ISO 14230-1、ISO 17987-4 LIN、ISO 20794-4 CXPI 及其他标准、ISO 27145-4 VOBD 规定。

@@ front:introduction#10 f574185e
注：本文件中的诊断服务已在多种应用中实现，例如道路车辆——行车记录仪系统、道路车辆——牵引车与被牵引车之间电气连接上的数字信息交换、道路车辆——诊断系统等。本文件今后的修订将对上述实施标准保持长期向后兼容。

@@ front:introduction#12 7614c8aa
<table><tr><td rowspan=1 colspan=1>OSI 七层<sup>a</sup></td><td rowspan=1 colspan=7>增强诊断服务</td><td rowspan=1 colspan=1>VOBD</td></tr><tr><td rowspan=1 colspan=1>应用层（第 7 层）</td><td rowspan=1 colspan=7>ISO 14229-1、ISO 14229-3 UDSonCAN、ISO 14229-4 UDSonFR、ISO 14229-5 UDSonIP、ISO 14229-6 UDSonK-Line、ISO 14229-7 UDSonLIN、ISO 14229-8 UDSonCXPI、其他标准</td><td rowspan=1 colspan=1>ISO 27145-3</td></tr><tr><td rowspan=1 colspan=1>表示层（第 6 层）</td><td rowspan=1 colspan=7>由车辆制造商规定</td><td rowspan=1 colspan=1>ISO 27145-2</td></tr><tr><td rowspan=1 colspan=1>会话层（第 5 层）</td><td rowspan=1 colspan=8>ISO 14229-2</td></tr><tr><td rowspan=1 colspan=1>传输层（第 4 层）</td><td rowspan=2 colspan=1>ISO 15765-2</td><td rowspan=2 colspan=1>ISO 10681-2</td><td rowspan=2 colspan=1>ISO 13400-2</td><td rowspan=2 colspan=1>不适用</td><td rowspan=2 colspan=1>ISO 17987-2</td><td rowspan=2 colspan=1>ISO 20794-3</td><td rowspan=1 colspan=1>其他标准</td><td rowspan=4 colspan=1>ISO 27145-4</td></tr><tr><td rowspan=1 colspan=1>网络层（第 3 层）</td><td rowspan=1 colspan=1>其他标准</td></tr><tr><td rowspan=1 colspan=1>数据链路层（第 2 层）</td><td rowspan=1 colspan=1>ISO 11898-1</td><td rowspan=1 colspan=1>ISO 17458-2</td><td rowspan=1 colspan=1>ISO 13400-3</td><td rowspan=1 colspan=1>ISO 14230-2</td><td rowspan=1 colspan=1>ISO 17987-3</td><td rowspan=2 colspan=1>ISO 20794-4</td><td rowspan=1 colspan=1>其他标准</td></tr><tr><td rowspan=1 colspan=1>物理层（第 1 层）</td><td rowspan=1 colspan=1>ISO 11898-2</td><td rowspan=1 colspan=1>ISO 17458-4</td><td rowspan=1 colspan=1>IEEE 802.3</td><td rowspan=1 colspan=1>ISO 14230-1</td><td rowspan=1 colspan=1>ISO 17987-4</td><td rowspan=1 colspan=1>其他标准</td></tr><tr><td rowspan=1 colspan=9><sup>a</sup> 七层依据 ISO/IEC 7498-1 和 ISO/IEC 10731。</td></tr></table>

@@ front:introduction#14 b6145379
**道路车辆——统一诊断服务（UDS）——**

@@ front:introduction#15 31396b23
第 1 部分：应用层

@@ 1#1 8c8d1821
本文件规定了与数据链路无关的诊断服务要求。诊断测试设备（客户端）借助这些服务，可以控制连接在道路车辆内嵌串行数据链路上的车载电子控制单元（ECU，服务器）中的诊断功能，例如电子燃油喷射、自动变速器、防抱死制动系统等。

@@ 1#2 37528adb
本文件规定了若干通用服务，使诊断测试设备（客户端）能够停止或恢复数据链路上的非诊断消息传输。

@@ 1#3 211150e6
本文件不适用于两个电子控制单元之间在车辆通信数据链路上的非诊断消息传输。但本文件并不限制在某个 ECU 中实现车载测试设备（客户端），以利用车辆通信数据链路上的诊断服务进行双向诊断数据交换。

@@ 1#4 586573d3
本文件不规定任何实现要求。

@@ 2#1 92ae9c3b
下列文件中的内容通过文中的规范性引用而构成本文件必不可少的条款。凡是注日期的引用文件，仅该日期对应的版本适用于本文件；凡是不注日期的引用文件，其最新版本（包括所有的修改单）适用于本文件。

@@ 2#2 df0a0152
ISO 14229-2，道路车辆——统一诊断服务（UDS）——第 2 部分：会话层服务

@@ 2#3 5c304c74
ISO 7816-8，识别卡——集成电路卡——第 8 部分：安全操作命令与机制

@@ 2#4 130b30ab
ISO/IEC 9594-8，信息技术——开放系统互连——目录——第 8 部分：公钥与属性证书框架

@@ 2#5 ec4b9691
IEEE 754-2008，IEEE 浮点运算标准

@@ 2#6 a0eed8a8
IEEE 1609.2，车载环境无线接入标准——应用与管理消息的安全服务

@@ 2#7 a18e4efc
X.509，信息技术——开放系统互连——目录：公钥与属性证书框架

@@ 2#8 afc82acf
RFC 5280，互联网工程任务组——互联网 X.509 公钥基础设施证书与证书吊销列表（CRL）规范

@@ 2#9 373ded72
RFC 5755，互联网工程任务组——用于授权的互联网属性证书规范

@@ 3#1 ee953a2a
下列术语和定义适用于本文件。

@@ 3#2 86cdbb62
ISO 和 IEC 在以下地址维护用于标准化的术语数据库：

@@ 3#3 48a0ecf0
— ISO 在线浏览平台：https://www.iso.org/obp

@@ 3#4 f266072c
— IEC Electropedia：http://www.electropedia.org/

@@ 3#6 29ca394f
**引导存储分区**（boot memory partition）

@@ 3#7 4966ee79
服务器（3.18）存储器中存放引导软件（3.2）的区域

@@ 3#9 7fc67586
**引导软件**（boot software）

@@ 3#10 b49275f1
在服务器（3.18）存储器的特殊区域中执行的软件，主要用于引导 ECU（3.9）并执行服务器编程

@@ 3#11 0286b0dc
注 1：该存储区在正常编程过程中不被擦除；当服务器应用程序缺失或被判定无效时执行，以始终保证对服务器重新编程的能力。

@@ 3#12 572e73e2
注 2：见 0 和 17.3.1.1。

@@ 3#14 d7e08495
**客户端**（client）

@@ 3#15 04cb768a
作为测试设备（3.20）的一部分、使用诊断服务（3.6）的功能

@@ 3#16 f4885621
注 1：测试设备通常还会使用数据库管理、特定解析、人机界面等其他功能。

@@ 3#18 36ebca95
**诊断通道**（diagnostic channel）

@@ 3#19 ae7c6d1b
从客户端（3.3）到服务器（3.18）、用于诊断通信的专用传输路径

@@ 3#20 768f5acd
注 1：同时连接到同一服务器的多个客户端，可以通过各自的测试设备（3.20）源地址加以区分。

@@ 3#22 54647208
**诊断数据**（diagnostic data）

@@ 3#23 c144ed8a
位于电子控制单元（3.9）存储器中、可由测试设备（3.20）查看和/或修改的数据

@@ 3#24 65410f91
注 1：诊断数据包括模拟量输入和输出、数字量输入和输出、中间值以及各类状态信息。

@@ 3#25 cfdd0bf2
注 2：诊断数据的示例有车速、节气门开度、后视镜位置、系统状态等。诊断数据定义了三类值：

@@ 3#26 bf6818f1
当前值：电子控制单元在正常运行中当前使用（或由正常运行产生）的值；

@@ 3#27 014920c9
存储值：在特定时刻（例如发生故障时或周期性地）制作的当前值内部副本；该副本在电子控制单元的控制下制作；

@@ 3#28 50daf8a2
— 静态值：例如 VIN。

@@ 3#30 58e43a5d
服务器（3.18）没有义务为诊断目的保存其数据的内部副本，此时测试设备只能请求当前值。

@@ 3#31 c39b43bf
注 3：定义维修站会话或开发测试会话，会选择不同的服务器功能（例如，可能只有在开发测试会话中才允许访问全部存储位置）。

@@ 3#33 8cd46dc4
**诊断服务**（diagnostic service）

@@ 3#34 ac7d7ef4
由客户端（3.3）发起的信息交换，用于向服务器（3.18）请求诊断信息和/或出于诊断目的修改其行为

@@ 3#36 8bb11d37
**诊断会话**（diagnostic session）

@@ 3#37 527f5c6c
服务器（3.18）内的一种状态，在该状态下启用一组特定的诊断服务（3.6）和功能

@@ 3#39 6595a88d
**诊断故障码**（diagnostic trouble code）

@@ 3#41 0b4d7270
车载诊断系统所识别出的故障状况的通用数字标识

@@ 3#44 7cd1f9dd
电子控制单元：提供所连接传感器及控制网络相关信息的单元

@@ 3#45 20b8b5af
注 1：被视为电子控制单元的系统包括防抱死制动系统（ABS）和发动机管理系统。

@@ 3#47 e9a726bf
**功能单元**（functional unit）

@@ 3#48 f025a7c5
一组功能相近或互补的诊断服务（3.6）

@@ 3#50 7996ec82
**本地服务器**（local server）

@@ 3#51 ad4e0ac8
与客户端（3.3）连接在同一本地网络上、并与客户端处于同一地址空间的服务器（3.18）

@@ 3#53 343e2e0a
**永久 DTC**（permanent DTC）

@@ 3#54 57d42ee7
即使收到清除 DTC 的请求，仍保存在非易失性存储器中，直到满足其他（通常为法规规定的）条件（例如每个 DTC 的相应监测项均已成功通过）为止的诊断故障码（3.8）

@@ 3#55 defb43bf
注 1：全部必要要求参见相关法规。

@@ 3#57 97b77e80
**记录**（record）

@@ 3#58 a86fd949
通过同一标识手段共同引用的一个或多个诊断数据（3.5）元素

@@ 3#59 910779d6
注 1：包含若干输入/输出数据和故障码的快照即是一种记录。

@@ 3#61 58712df3
**远程服务器**（remote server）

@@ 3#63 d62f70b0
不直接连接到主诊断网络的服务器（3.18）

@@ 3#64 1e373a76
注 1：远程服务器通过远程地址标识。远程地址构成独立于主网络地址的自有地址空间。

@@ 3#65 9a049bd4
注 2：远程服务器经由主网络上的本地服务器（3.11）访问。主网络上的每个本地服务器都可作为通往一组独立远程服务器的网关。因此，一个远程服务器始终由一对地址标识：一个本地地址，标识通往远程网络的网关；一个远程地址，标识远程服务器本身。

@@ 3#67 65b657f4
**远程客户端**（remote client）

@@ 3#68 c0fe66ce
不直接连接到主诊断网络的客户端（3.3）

@@ 3#69 6eb72b99
注 1：远程客户端通过远程地址标识。

@@ 3#70 384f74a8
注 2：远程地址构成独立于主网络地址的自有地址空间。

@@ 3#72 f03d145b
**重编程软件**（reprogramming software）

@@ 3#73 4a4a8ce4
引导软件（3.2）中用于对电子控制单元（3.9）重新编程的部分

@@ 3#75 eea4ea0b
**安保**（security）

@@ 3#76 08bedc02
防止车辆模块经由车辆诊断数据（3.5）链路遭受“未授权”入侵的机制

@@ 3#78 d3c7a723
**服务器**（server）

@@ 3#79 82144210
作为电子控制单元（3.9）的一部分、提供诊断服务（3.6）的功能

@@ 3#80 6b238f89
注 1：本文件区分服务器（即功能）与电子控制单元，以保证与具体实现无关。

@@ 3#82 b631d28d
**受支持的 DTC**（supported DTC）

@@ 3#83 35040d30
当前已配置/标定、并已使能在预定车辆条件下运行的诊断故障码（3.8）。

@@ 3#85 74b2b329
**测试设备**（tester）

@@ 3#86 ccc269e6
控制车上电子控制单元（3.9）的测试、检查、监测或诊断等功能的系统，可专供某类操作人员使用（例如供修理厂技师使用的非车载诊断仪、供装配厂使用的非车载测试工具，或车载测试设备）

@@ 3#87 d53119b5
注 1：测试设备也称为客户端（3.3）。

@@ 4#1 92726741
.con 服务原语 .confirmation（确认）  
.ind 服务原语 .indication（指示）  
.req 服务原语 .request（请求）  
A\_PCI 应用层协议控制信息（application layer protocol control information）  
ACR 基于挑战–响应的认证（Authentication with Challenge-Response）  
APCE 基于 PKI 证书交换的认证（Authentication with PKI Certificate Exchange）  
BER 基本编码规则，依据 ITU-T X.690（Basic Encoding Rules）  
CMAC 基于分组密码的消息认证码（Cipher-based Message Authentication Code）  
CVC 卡可验证证书（Card Verifiable Certificate）  
ECU 电子控制单元（electronic control unit）  
EDR 事件数据记录器（event data recorder）  
GMAC Galois 消息认证码（Galois Message Authentication Code）  
HMAC 基于哈希的消息认证码（Hash-based Message Authentication Code）  
N/A 不适用（not applicable）  
NR\_SI 否定响应服务标识符（negative response service identifier）  
NRC 否定响应码（negative response code）  
OID 对象标识符，依据 ISO/IEC 9834-1（Object Identifier）  
OSI 开放系统互连（open systems interconnection）  
PKCS 公钥密码学标准（Public-Key Cryptography Standards）  
PKI 公钥基础设施（Public-Key Infrastructure）  
POWN 所有权证明（Proof of Ownership）  
RA 远程地址（remote address）  
SA 源地址（source address）  
SI 服务标识符（service identifier）  
TA 目标地址（target address）  
TA\_type 目标地址类型（target address type）  
X.509 PKI 标准，依据 ISO/IEC 9594-8

@@ 5#1 f88d06a5
本文件以 OSI 服务约定（ISO/IEC 10731）中适用于诊断服务的约定为基础。

@@ 5#2 fb7cd46b
这些约定规定了服务用户与服务提供者之间的交互。服务用户与服务提供者之间通过服务原语传递信息，服务原语可以携带参数。

@@ 5#3 359afcc9
服务与协议之间的区别概括于图 1。

@@ 5#6 6f310eb0
本文件同时定义了确认服务和非确认服务。

@@ 5#7 e2141e72
确认服务使用 request、req\_confirm、indication、response、rsp\_confirm 和 confirmation 共六个服务原语。

@@ 5#8 af6056b9
非确认服务只使用 request、req\_confirm 和 indication 服务原语。

@@ 5#9 3c15db17
对本文件定义的所有服务，request 与 indication 服务原语始终具有相同的格式和参数。因此，对所有服务而言，response 与 confirmation 服务原语（req\_confirm 和 rsp\_confirm 除外）也始终具有相同的格式和参数。本文件定义服务原语时，只列出 request 和 response 服务原语。

@@ 6#1 65f0201c
图 2 描述了 UDS 系列文件按 OSI 模型的对应关系。
