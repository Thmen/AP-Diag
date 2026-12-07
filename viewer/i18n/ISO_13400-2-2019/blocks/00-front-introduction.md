@@ front:introduction#1 de3615d4
车辆诊断通信自首批法规规定的排放相关诊断引入起步，历经多年演进，如今已覆盖从排放相关诊断到车辆制造商专用应用（如标定或电子部件软件更新）的各类用例。

@@ front:introduction#2 f26e2ba8
随着新的车内网络通信技术引入，车辆服务端与客户端 DoIP 实体之间的接口已多次调整，以适应每种新网络通信技术的具体特性；这些技术需要优化的数据链路层定义和传输协议开发，才能使新的车内网络可用于诊断通信。

@@ front:introduction#3 28106587
随着服务端存储容量不断增大、对更新日益增多的软件和这些控制单元所提供的更多功能的需求上升，连接网络与总线的技术在复杂度和速度上已被推向与计算机网络相当的水平。各类应用（线控、信息娱乐）要求高带宽和实时网络（如 FlexRay、MOST），而这些网络无法改造成直接提供车辆接口。因此需要通过网关在车内网络与面向客户端 DoIP 实体的车辆接口之间路由并转换消息。

@@ front:introduction#4 b2b2f0cb
ISO 13400 的所有部分均适用于在 IP 通信网络上实现的车辆诊断系统。

@@ front:introduction#5 7bc4e09f
制定 ISO 13400 系列是为了规定在 IP 通信链路上实现的车辆诊断系统的通用要求。

@@ front:introduction#6 23dc35f8
尽管主要面向诊断系统，ISO 13400 在制定时也旨在满足其他需要传输协议和网络层服务的基于 IP 的系统所提出的要求。

@@ front:introduction#7 c5a5e0eb
ISO 13400 系列旨在描述一种标准化的车辆接口，该接口：

@@ front:introduction#8 83bc7f3b
— 将车内网络技术与客户端 DoIP 实体的车辆接口要求分离，从而提供长期稳定的车外通信接口；

@@ front:introduction#9 ebd1ced5
利用现有行业标准，定义一种长期稳定、先进且既可用于法规规定诊断通信、也可用于制造商专用用例的通信标准；

@@ front:introduction#10 141e753e
— 通过使用现有的适配层，能够方便地适配新的物理层与数据链路层，包括有线和无线连接；以及

@@ front:introduction#11 7e6fe0e9
— 允许车内和车外的 DoIP 实体进行连接。

@@ front:introduction#12 360c6400
为实现上述目标，本文件基于 ISO/IEC 7498-1 和 ISO/IEC 10731[1] 规定的开放系统互连（OSI）基本参考模型，该模型将通信系统划分为七层。

@@ front:introduction#13 e28d0336
图 1 给出了超出本文件范围的通信框架概览，其中包括相关标准：

@@ front:introduction#14 2947fdd3
— 车辆诊断通信框架，由 ISO 14229-1[3]、ISO 14229-2[4] 和 ISO 14229-5[5] 组成。

@@ front:introduction#15 9706b70d
— 表示层标准，例如车辆制造商（VM）专用的标准或 ISO 22901 ODX[6]。

@@ front:introduction#16 714ac4c5
— OSI 底层框架，由 ISO 13400-3 和 ISO 13400-4[2] 组成。

@@ front:introduction#17 c0f9bc51
ISO 13400 系列和 ISO 14229-5[5] 基于 OSI 服务约定（ISO/IEC 10731）[1] 中规定的、适用于所有层和诊断服务的约定。

@@ front:introduction#22 79900d13
本协议标准由一个或多个 DoIP 实体实现，具体取决于车辆的网络架构。图 2 给出了连接到 DoIP 边缘节点的客户端 1（外部客户端）以及车辆内部网络中的客户端 2（内部客户端）。除另有说明外，假定 DoIP 客户端实体无论连接到哪个网络，其行为都相同。

@@ front:introduction#23 73c019af
必要时，本文件区分“内部客户端”和“外部客户端”，以便对某项要求或陈述作出限定。

@@ front:introduction#24 9d7e8c2a
在本文件中，各项要求均被赋予形如 "X.DoIP-yyy" 的唯一编号，便于需求跟踪与引用。

@@ front:introduction#25 311a83a0
— X = OSI 层号；以及

@@ front:introduction#26 2379bbc8
— DoIP-yyy = 需求编号；以及

@@ front:introduction#27 ee552f93
— xL = x 为 OSI 层缩写[8 = APP，7 = AL，6 = PL，5 = SL，4 = TL，3 = NL，2 = DLL，1 = PHY，0 = SPP]。

@@ front:introduction#28 944c7efc
注：本文件中的要求并非顺序编号，因为文件制定过程中各条要求的顺序发生过变化。

@@ front:introduction#29 e157cc13
以“车辆应实现……”形式表述的要求，意味着除非另有明确说明，所有 DoIP 实体都应实现所要求的功能。若车辆网络上存在多个 DoIP 实体，各 DoIP 实体的实现细节可能略有差异（例如用于识别目的），从而使客户端 DoIP 实体能够识别出支持本协议标准的各个 DoIP 网关。

@@ front:introduction#31 f5dd9ee4
凡引用 RFC 文件之处，请注意这些文件使用 “shall/shall not” 形式表述要求。

@@ front:introduction#33 24866a6b
**道路车辆——基于互联网协议的诊断通信（DoIP）——**

@@ front:introduction#34 82a2c351
第 2 部分：

@@ front:introduction#35 16d1e23e
**传输协议与网络层服务**
