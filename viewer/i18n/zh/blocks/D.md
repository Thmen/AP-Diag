@@ D#1 30822b7b
**存储数据传输功能单元数据参数定义**

@@ D.1#1 36f90bb5
表 D.1 给出了 DTC 组定义。

@@ D.1#2 2c489dcd
<table><tr><td rowspan=1 colspan=1>字节值</td><td rowspan=1 colspan=1>描述</td><td rowspan=1 colspan=1>Cvt</td><td rowspan=1 colspan=1>助记符</td></tr><tr><td rowspan=1 colspan=1>000000₁₆ 至 0000FF₁₆</td><td rowspan=1 colspan=1>该取值范围保留给将来的法规要求。</td><td rowspan=1 colspan=1>M</td><td rowspan=1 colspan=1>RFLU</td></tr><tr><td rowspan=8 colspan=1>由车辆制造商确定</td><td rowspan=1 colspan=1>动力总成组：发动机和变速器</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>PG</td></tr><tr><td rowspan=1 colspan=1>动力总成 DTC</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>PDTC_</td></tr><tr><td rowspan=1 colspan=1>底盘组</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>CG</td></tr><tr><td rowspan=1 colspan=1>底盘 DTC</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>CDTC_</td></tr><tr><td rowspan=1 colspan=1>车身组</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>BG</td></tr><tr><td rowspan=1 colspan=1>车身 DTC</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>BDTC_</td></tr><tr><td rowspan=1 colspan=1>网络通信组</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>NCG</td></tr><tr><td rowspan=1 colspan=1>网络通信 DTC</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>NCDTC_</td></tr><tr><td rowspan=1 colspan=1>FFFF00₁₆ 至 FFFFFE₁₆</td><td rowspan=1 colspan=1>低字节应始终为表 D.15 所定义的 FunctionalGroupIdentifier。例如，值 FFFF33₁₆ 应等同于排放组（EmissionsGroup），值 FFFFD0₁₆ 应等同于安全组（Safety Group）。</td><td rowspan=1 colspan=1>M</td><td rowspan=1 colspan=1>FGID_</td></tr><tr><td rowspan=1 colspan=1>FFFFFF₁₆</td><td rowspan=1 colspan=1>所有组（所有 DTC）</td><td rowspan=1 colspan=1>M</td><td rowspan=1 colspan=1>AG</td></tr></table>

@@ D.2.1#1 550be920
本条规定与 ReadDTCInformation 服务一同使用的 DTCStatusMask/statusOfDTC 参数的映射。每个服务器都应遵守下表所定义的、按位打包存储 DTC 状态信息的约定。各位域的实际用法应在实施标准中定义。

@@ D.2.1#2 a9fa4fc8
TestFailed 位的状态不应与监控器状态所关联的失效安全行为直接挂钩。也就是说，若要触发与某个监控器状态相关联的失效安全行为，需要另外维护一组状态位。DTC 状态与失效安全相关监控器状态之间是否采用、以及如何采用和实现某种同步机制，应由车辆制造商定义。

@@ D.2.1#3 c1f4829e
以下是描述 DTC 状态位定义时所用的定义列表。

@@ D.2.1#4 cfd68515
— 测试（Test）：测试是一种车载诊断软件算法，通常在单个操作周期内判定某个部件或系统的故障状态。有些测试在一个操作周期中只运行一次；另一些测试可在每个程序循环中运行，采样频率可高达每几毫秒一次。测试的最终结果代表一个完全成熟/确认的状况（即通过或失败）。这意味着，若某测试需要故障状况持续特定时间，或需要评估额外的合理性检查后才认定部件失效，则只有在全部成熟判据都满足之后，该测试才返回“Failed”状况。每个 DTC 都与一个代表可检测故障症状的测试相关联。

@@ D.2.1#6 2639c891
测试样本（Test Sample）：测试样本表示在满足测试运行判据时，DTC 测试单次执行所得的“通过”或“失败”结果。它代表单个样本，因此通常不是完全成熟/确认的状况。对于支持 DTC 故障检测计数器（DTC Fault Detection Counter）的 ECU，表示失败的测试样本将使 DTC 故障检测计数器增加特定量，表示通过的测试样本将使其减少特定量。

@@ D.2.1#7 b1e3eee2
完成（Complete）：“完成”表示测试已能够判定当前操作周期中是否存在故障（完成并不意味着失败）。

@@ D.2.1#8 c2b443cd
— 测试结果（Test results）：测试运行期间或完成之后，可以向内部故障处理程序指示以下结果之一：

@@ D.2.1#9 a9fe9dc9
— PreFailed：ECU 中的测试可用此状态表示该测试当前正在使某个失败状况成熟。此信息的一个用例是在生产制造中加快故障检测以优化工作流程，同时在现场使用中保持故障容忍度。

@@ D.2.1#10 523c5833
— Failed：此状态在测试运行至完成后可用，表示一个完全成熟的失败状况。

@@ D.2.1#11 d5d58ba6
— Passed：此状态在测试运行至完成后可用，表示系统或部件未失效。

@@ D.2.1#12 10aff9c0
失效（Failure）：失效是指部件或系统无法实现其预期功能。当故障状况被检测到并持续足够长的时间（意味着某测试返回了“Failed”结果）时，即发生了失效。术语“failure”与“malfunction”可互换使用。

@@ D.2.1#13 ab31e99f
— 监控器（Monitor）：监控器由一个或多个用于判定部件或系统是否正常工作的测试组成。

@@ D.2.1#14 4404d9cd
监控循环（Monitoring cycle）：监控循环是监控器运行至完成所用的时间。它是由制造商定义的一组条件，在此期间监控器的测试可以运行。一个监控循环可以在一个操作周期内执行多次，也可以跨越多个操作周期执行一次。

@@ D.2.1#15 fe0cc731
操作周期（Operation Cycle）：操作周期规定监控器运行的开始和结束条件。在一个操作周期中，可能已完成若干个监控循环（无论其测试结果如何）。一个 ECU 可以支持多个操作周期。对于车身和底盘 ECU，操作周期由制造商定义（例如从 ECU 上电到下电之间的时间，或从点火开关接通到断开之间的时间）。对于动力总成 ECU，还有定义操作周期的附加判据。排放相关的动力总成 ECU 使用发动机运行或发动机关闭时间段来定义操作周期，称为驾驶循环。如果某个 DTC 状态位的复位条件与操作周期的开始相关联，那么它也可以被视为上一个循环的结束（即并非总能区分每个操作周期的开始与结束）。

@@ D.2.1#17 86b1ef99
注：对于排放相关的监控器，操作周期开始和结束的判据由法规定义。

@@ D.2.1#18 980e852a
待定（Pending）：失效的待定状态定义为：某测试在当前操作周期或上一个已完成的操作周期中针对该测试报告了“Failed”结果。一旦该测试在此失效的一个完整操作周期内报告了“Passed”状况，待定状态即被复位。

@@ D.2.1#19 08c7ff11
确认阈值（Confirmation Threshold）：失效的确认状态定义为：在给定数量的、测试已运行至完成的操作周期中，该测试均报告了“Failed”。对于非 OBD 用例，操作周期阈值通常定义为一；对于 OBD 用例，该阈值通常大于一。实现可以使用行程计数器（Trip Counter，见图 D.9）作为将确认状态从 0 变为 1 的触发条件。行程计数器统计发生故障的操作周期（驾驶循环）数。若计数器达到阈值（例如 2 个驾驶循环），则确认位从 0 变为 1。

@@ D.2.1#20 f34f5824
老化阈值（Aging Threshold）：DTC 的老化定义为：在给定数量的、由车辆制造商或法规定义的操作周期中，某测试均未报告“Failed”结果；至于相应循环是否按测试在该循环中是否运行至完成来触发老化计数器递增，由车辆制造商规定。实现可以使用老化计数器（见图 D.11）作为将确认状态从 1 变为 0、并从非易失性存储器中擦除 DTC 信息的触发条件。老化计数器统计满足前述判据的循环（例如暖机循环）数。若该计数器达到阈值（例如 40 个暖机循环），则确认位从 1 变为 0。

@@ D.2.1#21 8932fcd8
驾驶循环（Driving cycle）：用于排放相关 ECU 的一种特定类型的操作周期。详见“OperationCycle”。在排放相关 ECU 中，应只支持一个操作周期，该操作周期与法规所定义的驾驶循环相同。

@@ D.2.1#22 07960c61
— 监控器级使能条件（Monitor Level Enable Conditions）：允许监控器运行并报告测试结果的判据/条件。

@@ D.2.1#23 a9ec45ec
DTC 状态更新条件（DTC Status Update Condition）：允许监控器更新全部 DTC 状态位的条件（例如 controlDTCSetting 的 DTCSettingType 不等于“off”）。这一通用条件适用于所有 DTC 状态位转换 [即如果此条件为假，则除收到 clearDiagnosticInformation 命令所触发的状态位复位外（见 10.8.1 和 12.2.1），图 D.1 至图 D.8 所示的任何转换都不应被允许]。

@@ D.2.1#24 7b234a31
DTC 存储条件（DTC Storage Condition）：由车辆制造商定义的条件，指示相关 DTC 状态位以及可被更新的相关 DTC 数据（例如 DTC 扩展数据或快照数据）是否被更新并存储到非易失性存储器中。

@@ D.2.2#1 789e981a
伪代码数据字典定义了每个 statusOfDTC 位的伪代码定义中所用的变量。

@@ D.2.2#2 cba610cf
表 D.2 规定了伪代码数据字典。

@@ D.2.2#4 1e8d72fc
<table><tr><td rowspan=1 colspan=1>变量</td><td rowspan=1 colspan=1>描述</td></tr><tr><td rowspan=1 colspan=1>initializationFlag_TF<br>initializationFlag_TFTOC<br>initializationFlag_PDTC<br>initializationFlag_CDTC<br>initializationFlag_TNCSLC<br>initializationFlag_TFSLC<br>initializationFlag_TNCTOC<br>initializationFlag_WIR</td><td rowspan=1 colspan=1>以下伪代码中使用的标志，用于确保 DTC 状态位的初始化操作只执行一次。至少应在 ECU 首次上电之前将这些标志默认设为 FALSE。这些变量应保持锁存为 TRUE，直到 ECU 软件复位或执行其他此类车辆制造商专用的复位为止。<br>FALSE = 未执行初始化<br>TRUE = 已执行初始化</td></tr><tr><td rowspan=1 colspan=1>lastOperationCycle</td><td rowspan=1 colspan=1>存储变量，用于记录最近一次完成的操作周期。应在以下伪代码给出的相应初始化阶段为该变量赋值。</td></tr><tr><td rowspan=1 colspan=1>currentOperationCycle</td><td rowspan=1 colspan=1>存储变量，用于记录当前操作周期。在 DTC 状态位逻辑范围之外持续更新。</td></tr><tr><td rowspan=1 colspan=1>failedOperationCycle</td><td rowspan=1 colspan=1>存储变量，用于记录最近一次失败的操作周期。应在以下伪代码给出的相应初始化阶段为该变量赋值。</td></tr><tr><td rowspan=1 colspan=1>confirmStage</td><td rowspan=1 colspan=1>存储变量，用于记录 confirmedDTC 状态位伪代码的运行阶段。</td></tr></table>

@@ D.2.3#1 2ef86e78
表 D.3 规定了 DTC 状态位“0”testFailed。

@@ D.2.3#2 1dbbb582
<table><tr><td rowspan=1 colspan=1>位</td><td rowspan=1 colspan=2>描述</td><td rowspan=1 colspan=1>Cvt</td><td rowspan=1 colspan=1>助记符</td></tr><tr><td rowspan=7 colspan=1>0</td><td rowspan=1 colspan=2>testFailed</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>TF</td></tr><tr><td rowspan=1 colspan=4>该位应指示最近一次执行的测试的结果。逻辑“1”应表示上一次测试失败，即该失效已完全成熟。如果最近一次完成的测试返回“Passed”结果（即失效已不再存在），则复位为逻辑“0”。</td></tr><tr><td rowspan=1 colspan=2>成功执行 ClearDiagnosticInformation 服务后的位状态</td><td rowspan=1 colspan=2>逻辑“0”</td></tr><tr><td rowspan=1 colspan=4>调用 ClearDiagnosticInformation 后复位为逻辑“0”。</td></tr><tr><td rowspan=1 colspan=4>位状态定义：<br>“0” = DTC 测试的最近结果表明未检测到失效。<br>“1” = DTC 测试的最近结果表明为已成熟的失败结果。</td></tr><tr><td rowspan=1 colspan=1>#</td><td rowspan=1 colspan=3>伪代码操作</td></tr><tr><td rowspan=1 colspan=1>1<br>2<br>3<br>4<br>5<br>6<br>7</td><td rowspan=1 colspan=3>IF(initializationFlag_TF == FALSE)<br>Set initializationFlag_TF = TRUE<br>Set testFailed = 0<br>IF((most recent test result == PASSED) OR (ClearDiagnosticInformation requested == TRUE)<br>Set testFailed = 0<br>ELSE IF (most recent test result == FAILED)<br>Set testFailed = 1</td></tr></table>

@@ D.2.3#4 058dadc0
图 D.1 规定了 DTC 状态位“0”testFailed 的逻辑。

@@ D.2.3#6 8993c007
表 D.4 规定了 DTC 状态位“1”testFailedThisOperationCycle。

@@ D.2.3#7 e9f4ce9a
<table><tr><td rowspan=1 colspan=1>位</td><td rowspan=1 colspan=2>描述</td><td rowspan=1 colspan=1>Cvt</td><td rowspan=1 colspan=1>助记符</td></tr><tr><td rowspan=9 colspan=1>1</td><td rowspan=1 colspan=2>testFailedThisOperationCycle</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>TFTOC</td></tr><tr><td rowspan=1 colspan=4>该位应指示在当前操作周期中的任何时刻，诊断测试是否报告过 testFailed 结果（或者在当前操作周期中、且在最近一次调用 ClearDiagnosticInformation 之后，是否报告过 testFailed 结果）。新的操作周期开始时，或调用 ClearDiagnosticInformation 后，复位为逻辑“0”。<br>如果该位被置为逻辑“1”，则应保持为“1”，直到新的操作周期开始。</td></tr><tr><td rowspan=1 colspan=2>成功执行 ClearDiagnosticInformation 服务后的位状态</td><td rowspan=1 colspan=2>逻辑“0”</td></tr><tr><td rowspan=1 colspan=4>调用 ClearDiagnosticInformation 后复位为逻辑“0”。</td></tr><tr><td rowspan=1 colspan=4>位状态定义：<br>“0” = 在当前操作周期中，或在当前操作周期中调用 ClearDiagnosticInformation 之后，未报告过 testFailed 结果。<br>“1” = 在当前操作周期中至少报告过一次 testFailed 结果。</td></tr><tr><td rowspan=1 colspan=1>#</td><td rowspan=1 colspan=3>伪代码操作</td></tr><tr><td rowspan=1 colspan=1>1<br>2<br>3</td><td rowspan=3 colspan=3>IF(initializationFlag_TFTOC == FALSE)<br>Set initializationFlag_TFTOC = TRUE<br>Set testFailedThisOperationCycle = 0<br>Set lastOperationCycle = currentOperationCycle<br>IF((currentOperationCycle != lastOperationCycle) OR (ClearDiagnosticInformation requested == TRUE))<br>Set lastOperationCycle = currentOperationCycle<br>Set testFailedThisOperationCycle = 0<br>ELSE IF (most recent test result == FAILED)<br>Set testFailedThisOperationCycle = 1</td></tr><tr><td rowspan=1 colspan=1>4<br>5<br>6<br>7</td></tr><tr><td rowspan=1 colspan=1>8<br>9</td></tr></table>

@@ D.2.3#8 73da42f5
图 D.2 规定了 DTC 状态位“1”testFailedThisOperationCycle 的逻辑。

@@ D.2.3#11 cce683c1
表 D.5 规定了 DTC 状态位“2”pendingDTC。

@@ D.2.3#12 937363cf
<table><tr><td>位</td><td colspan="2">描述</td><td>Cvt</td><td>助记符</td></tr><tr><td>2</td><td colspan="2">pendingDTC</td><td>U</td><td>PDTC</td></tr><tr><td rowspan="8"></td><td colspan="5">该位应指示在当前或上一个已完成的操作周期中的任何时刻，诊断测试是否报告过 testFailed 结果。只有当测试运行并完成时，才应更新该状态。置位 pendingDTC 位与置位 TestFailedThisOperationCycle 位的判据相同。区别在于 testFailedThisOperationCycle 在每个操作周期开始时被清除，</td></tr><tr><td colspan="2">而 pendingDTC 位要等到某个操作周期完成、且在该循环中测试至少通过一次且从未失败后才被清除。如果测试在当前操作周期中未完成，则不应改变该状态位。例如，</td><td rowspan="2"></td><td rowspan="2"></td></tr><tr><td colspan="2">如果监控器在已确认 DTC 被置位后停止运行，pendingDTC 应保持置位 = “1”。对于 OBD DTC，要求在第一个驾驶</td></tr><tr><td colspan="2">循环中检测到故障后即存储待定 DTC。成功执行 ClearDiagnosticInformation 服务后的位状态</td><td colspan="2">逻辑“0”</td></tr><tr><td colspan="2">调用 ClearDiagnosticInformation 后复位为逻辑“0”。</td><td colspan="2"></td></tr><tr><td colspan="4">位状态定义：“0” = 在完成一个测试已完成且未检测到故障的操作周期之后，或在调用 ClearDiagnosticInformation 服务时，该位应置为 0。“1” = 如果在当前操作周期中检测到故障，该位应置为 1 并锁存。</td></tr><tr><td># 伪代码操作 1 IF (initializationFlag_PDTC == FALSE)</td><td colspan="3"></td></tr><tr><td>2 3 4 5</td><td colspan="3">Set initializationFlag_PDTC = TRUE Set pendingDTC = 0 IF (ClearDiagnosticInformation requested == TRUE) Set pendingDTC = 0</td></tr><tr><td>6 7 8</td><td colspan="3">ELSE IF (most recent test result == FAILED) Set pendingDTC = 1 ELSE IF ((currentOperationCycle == stop) AND</td></tr><tr><td>9 Set pendingDTC = 0</td><td colspan="3">(testNotCompletedThisOperationCycle == 0) AND (testFailedThisOperationCycle == 0))</td></tr></table>

@@ D.2.3#14 4172f2e9
图 D.3 规定了 DTC 状态位“2”pendingDTC 的逻辑。

@@ D.2.3#16 2b81636b
表 D.6 规定了 DTC 状态位“3”confirmedDTC。

@@ D.2.3#17 57c59922
<table><tr><td rowspan=1 colspan=1>位</td><td rowspan=1 colspan=1>描述</td><td rowspan=1 colspan=1>Cvt</td><td rowspan=1 colspan=1>助记符</td></tr><tr><td rowspan=5 colspan=1>3</td><td rowspan=1 colspan=1>confirmedDTC</td><td rowspan=1 colspan=1>M</td><td rowspan=1 colspan=1>CDTC</td></tr><tr><td rowspan=1 colspan=3>该位应指示故障被检测到的次数是否已足以确保该 DTC 应被存储到长期存储器中。<br>confirmedDTC 并不总是表示在请求时刻故障仍然存在（可用 testFailed 判断请求时刻是否存在故障）。<br>调用 ClearDiagnosticInformation 后，或满足老化阈值后（例如 40 次发动机暖机期间未再检测到故障），复位为逻辑“0”。此外，当与该 DTC 关联的故障记录根据车辆制造商专用的故障存储器溢出要求被较新的 DTC 覆盖时，该位也被复位。<br>DTC 确认阈值和老化阈值由车辆制造商定义，或由车载诊断（On Board Diagnostic）法规强制规定。</td></tr><tr><td rowspan=1 colspan=1>成功执行 ClearDiagnosticInformation 服务后的位状态</td><td rowspan=1 colspan=2>逻辑“0”</td></tr><tr><td rowspan=1 colspan=3>调用 ClearDiagnosticInformation 后复位为逻辑“0”。</td></tr><tr><td rowspan=1 colspan=3>位状态定义：<br>“0” = 自最近一次调用 ClearDiagnosticInformation 以来，或在该 DTC 满足老化判据之后，该 DTC 从未被确认（或该 DTC 已因故障存储器溢出而被擦除）。<br>“1” = 自最近一次调用 ClearDiagnosticInformation 以来，该 DTC 至少被确认过一次，且尚未满足老化判据。</td></tr></table>

@@ D.2.3#19 e8909a48
**伪代码操作**
1 IF (initializationFlag\_CDTC == FALSE)   
2 Set initializationFlag\_CDTC = TRUE   
3 Set confirmedDTC = 0   
4 Set confirmStage = INITIAL\_MONITOR   
5 IF (confirmStage == INITIAL\_MONITOR)   
6 IF (confirmation threshold == TRUE)   
7 Set confirmedDTC = 1   
8 Reset aging status   
9 Set confirmStage = AGING\_MONITOR   
10 ELSE   
11 Set confirmedDTC = 0   
12 IF (confirmStage == AGING\_MONITOR)   
13 IF ((ClearDiagnosticInformation requested == TRUE) OR (aging   
threshold satisfied == TRUE))   
14 Set confirmedDTC = 0   
15 Set confirmStage = INITIAL\_MONITOR   
16 ELSE IF (most recent test result == FAILED)   
17 Reset aging status   
18 ELSE   
19 Update aging status as appropriate  
图 D.4 规定了 DTC 状态位“3”confirmedDTC 的逻辑。

@@ D.2.3#22 196be5af
表 D.7 规定了 DTC 状态位“4”testNotCompletedSinceLastClear。

@@ D.2.3#23 5714a310
<table><tr><td rowspan=1 colspan=1>位</td><td rowspan=1 colspan=2>描述</td><td rowspan=1 colspan=1>Cvt</td><td rowspan=1 colspan=1>助记符</td></tr><tr><td rowspan=7 colspan=1>4</td><td rowspan=1 colspan=2>testNotCompletedSinceLastClear</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>TNCSLC</td></tr><tr><td rowspan=1 colspan=4>该位应指示自最近一次调用 ClearDiagnosticInformation 以来，DTC 测试是否曾运行并完成。“1”应表示 DTC 测试尚未运行至完成。如果测试运行并通过，或测试运行并失败（例如 testFailedThisOperationCycle = “1”），则该位应置为“0”（并锁存）。</td></tr><tr><td rowspan=1 colspan=2>成功执行 ClearDiagnosticInformation 服务后的位状态</td><td rowspan=1 colspan=2>逻辑“1”</td></tr><tr><td rowspan=1 colspan=4>调用 ClearDiagnosticInformation 后复位为逻辑“1”。</td></tr><tr><td rowspan=1 colspan=4>位状态定义：<br>“0” = 自最近一次清除诊断信息以来，DTC 测试至少返回过一次通过或失败的测试结果。<br>“1” = 自最近一次清除诊断信息以来，DTC 测试尚未运行至完成。</td></tr><tr><td rowspan=1 colspan=1>#</td><td rowspan=1 colspan=3>伪代码操作</td></tr><tr><td rowspan=1 colspan=1>1<br>2<br>3<br>4<br>5<br>6<br>7</td><td rowspan=1 colspan=3>IF (initializationFlag_TNCSLC == FALSE)<br>Set initializationFlag_TNCSLC = TRUE<br>Set testNotCompletedSinceLastClear = 1<br>IF(ClearDiagnosticInformation requested = TRUE)<br>Set testNotCompletedSinceLastClear = 1<br>ELSE IF ((most recent test result = PASSED) OR (most recent test result = FAILED))<br>Set testNotCompletedSinceLastClear = 0</td></tr></table>

@@ D.2.3#24 3ad94384
图 D.5 规定了 DTC 状态位“4”testNotCompletedSinceLastClear 的逻辑。

@@ D.2.3#27 51559c21
表 D.8 规定了 DTC 状态位“5”testFailedSinceLastClear。

@@ D.2.3#28 87d132da
<table><tr><td rowspan=1 colspan=1>位</td><td rowspan=1 colspan=2>描述</td><td rowspan=1 colspan=1>Cvt</td><td rowspan=1 colspan=1>助记符</td></tr><tr><td rowspan=7 colspan=1>5</td><td rowspan=1 colspan=2>testFailedSinceLastClear</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>TFSLC</td></tr><tr><td rowspan=1 colspan=4>该位应指示自最近一次调用 ClearDiagnosticInformation 以来，DTC 测试是否以失败结果完成过（即这是锁存的 testFailedThisOperationCycle = “1”）。<br>“0”应表示测试尚未运行，或 DTC 测试已运行并通过（但从未失败）。如果测试运行并失败，则该位应保持锁存为“1”。该位是否因老化判据而复位、或因故障存储器溢出而复位，由车辆制造商负责规定。</td></tr><tr><td rowspan=1 colspan=2>成功执行 ClearDiagnosticInformation 服务后的位状态</td><td rowspan=1 colspan=2>逻辑“0”</td></tr><tr><td rowspan=1 colspan=4>调用 ClearDiagnosticInformation 后复位为逻辑“0”。</td></tr><tr><td rowspan=1 colspan=4>位状态定义：<br>“0” = 自最近一次清除诊断信息以来，DTC 测试未指示过失败结果。在满足老化阈值或发生故障存储器溢出时，该位是否也应复位为“0”，由车辆制造商负责规定。<br>“1” = 自最近一次清除诊断信息以来，DTC 测试至少返回过一次失败结果。</td></tr><tr><td rowspan=1 colspan=1>#</td><td rowspan=1 colspan=3>伪代码操作</td></tr><tr><td rowspan=1 colspan=1>1<br>2<br>3<br>4<br>5<br>6<br>7</td><td rowspan=1 colspan=3>IF(initializationFlag_TFSLC == FALSE)<br>Set initializationFlag_TFSLC = TRUE<br>Set testFailedSinceLastClear = 0<br>IF(ClearDiagnosticInformation requested == TRUE)<br>/* optional: OR (aging threshold satisfied == TRUE)<br>/* optional: OR (overflow criteria satisfied == TRUE)<br>Set testFailedSinceLastClear = 0<br>ELSE IF (most recent test result == FAILED)<br>Set testFailedSinceLastClear = 1</td></tr></table>

@@ D.2.3#29 64c15fcd
图 D.6 规定了 DTC 状态位“5”testFailedSinceLastClear 的逻辑。

@@ D.2.3#32 aa25afe4
**表 D.9 规定了 DTC 状态位“6”testNotCompletedThisOperationCycle。**

@@ D.2.3#33 1a10ff24
<table><tr><td rowspan=1 colspan=1>位</td><td rowspan=1 colspan=2>描述</td><td rowspan=1 colspan=1>Cvt</td><td rowspan=1 colspan=1>助记符</td></tr><tr><td rowspan=17 colspan=1>6</td><td rowspan=1 colspan=2>testNotCompletedThisOperationCycle</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>TNCTOC</td></tr><tr><td rowspan=1 colspan=4>该位应指示在当前操作周期中（或在当前操作周期中、最近一次调用 ClearDiagnosticInformation 之后），DTC 测试是否曾运行并完成。<br>逻辑“1”应表示 DTC 测试在当前操作周期中尚未运行至完成。如果测试运行并通过或失败，则该位应置为“0”（并锁存），直到新的操作周期开始。</td></tr><tr><td rowspan=1 colspan=2>成功执行 ClearDiagnosticInformation 服务后的位状态</td><td rowspan=1 colspan=2>逻辑“1”</td></tr><tr><td rowspan=1 colspan=4>调用 ClearDiagnosticInformation 后复位为逻辑“1”。</td></tr><tr><td rowspan=1 colspan=4>位状态定义：<br>“0” = 在当前驾驶循环中（或在当前操作周期中、最近一次清除诊断信息之后），DTC 测试已返回通过结果或 testFailedThisOperationCycle = “1”结果。<br>“1” = 在本操作周期中（或在本操作周期中、最近一次清除诊断信息之后），DTC 测试尚未运行至完成。</td></tr><tr><td rowspan=1 colspan=1>#</td><td rowspan=1 colspan=3>伪代码操作</td></tr><tr><td rowspan=1 colspan=1>1<br>2</td><td rowspan=11 colspan=3>IF(initializationFlag_TNCTOC == FALSE)<br>Set initializationFlag_TNCTOC = TRUE<br>Set testNotCompletedThisOperationCycle = 1<br>Set lastOperationCycle = currentOperationCycle<br>IF (ClearDiagnosticInformation requested == TRUE)<br>Set testNotCompletedThisOperationCycle = 1<br>ELSE IF(currentOperationCycle != lastOperationCycle)<br>Set lastOperationCycle = currentOperationCycle<br>Set testNotCompletedThisOperationCycle = 1<br>ELSE IF ((most recent test result == PASSED) OR (most recent test result == FAILED))<br>Set testNotCompletedThisOperationCycle = 0</td></tr><tr><td rowspan=1 colspan=1>3</td></tr><tr><td rowspan=1 colspan=1>4</td></tr><tr><td rowspan=1 colspan=1>5</td></tr><tr><td rowspan=1 colspan=1>6</td></tr><tr><td rowspan=1 colspan=1>7</td></tr><tr><td rowspan=1 colspan=1>8</td></tr><tr><td rowspan=1 colspan=1>9</td></tr><tr><td rowspan=1 colspan=1>10</td></tr><tr><td rowspan=1 colspan=1></td></tr><tr><td rowspan=1 colspan=1>11</td></tr></table>

@@ D.2.3#35 5abac0ef
图 D.7 规定了 DTC 状态位“6”testNotCompletedThisOperationCycle 的逻辑。  
![](./images/c13_10b29cf91ec19888eddb25254ff64e8e7442c0cbe0b3eb29cf9a9ba39be69bf8.jpg)  
<p class="caption" id="fig-D-7">Figure D.7 — DTC status bit 6 testNotCompletedThisOperationCycle logic</p>

@@ D.2.3#36 c04703b4
表 D.10 规定了 DTC 状态位“7”WarningIndicator requested。

@@ D.2.3#37 a895f3a6
<table><tr><td rowspan=1 colspan=1>位</td><td rowspan=1 colspan=1>描述</td><td rowspan=1 colspan=1>Cvt</td><td rowspan=1 colspan=1>助记符</td></tr><tr><td rowspan=5 colspan=1>7</td><td rowspan=1 colspan=1>warningIndicatorRequested</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>WIR</td></tr><tr><td rowspan=1 colspan=3>该位应报告与特定 DTC 相关联的任何警告指示器的状态。警告输出可以包括指示灯、显示的文本信息等。如果某个 DTC 不存在警告指示器，则该状态应默认为逻辑“0”状态。<br>激活警告指示器的条件应由车辆制造商/实现定义；但如果某个 DTC 的警告指示器处于点亮状态，则 confirmedDTC 也应被置为“1”（下述例外情况除外）。</td></tr><tr><td rowspan=1 colspan=1>成功执行 ClearDiagnosticInformation 服务后的位状态</td><td rowspan=1 colspan=2>逻辑“0”</td></tr><tr><td rowspan=1 colspan=3>调用 ClearDiagnosticInformation 后复位为逻辑“0”。某些 ECU 可能会在当前操作周期内锁存与特定已确认故障相关联的失效安全策略。如果在调用 ClearDiagnosticInformation 后，由于该锁存的失效安全策略仍在请求警告指示器，则该位不应被清除为逻辑“0”，而应保持为逻辑“1”，直到失效安全策略不再激活为止（例如测试完成并通过）。其他复位条件应由车辆制造商/实现定义。</td></tr><tr><td rowspan=1 colspan=3>位状态定义：<br>“0” = 服务器未请求激活 warningIndicator<br>“1” = 服务器正在请求激活 warningIndicator</td></tr></table>

@@ D.2.3#39 5536520d
**伪代码操作**
1 IF (initializationFlag\_WIR == FALSE)   
2 Set initializationFlag\_WIR = TRUE   
3 Set warningIndicatorRequested = 0   
4 IF (((ClearDiagnosticInformation requested == TRUE) OR (TestResult ==   
Passed)   
OR (vehicle manufacturer or implementation-specific warning indicator   
disable criteria are satisfied))   
AND ((warning indicator not requested on due to latched failsafe for   
particular DTC) OR (warning indicator not requested on by   
legislation)))   
5 Set warningIndicatorRequested = 0   
6 ELSE IF (((TestResult == Failed) AND (warning indicator exists for the   
particular DTC)   
AND ((confirmedDTC == 1)   
OR (vehicle manufacturer or implementation-specific warning indicator   
enable criteria are satisfied)))   
7 Set warningIndicatorRequested = 1  
图 D.8 规定了 DTC 状态位“7”WarningIndicator requested 的逻辑。

@@ D.2.4#1 9c1ac620
本示例概述了一个两操作周期的排放相关 OBD DTC 中 DTC 状态位的运作方式。图中展示了两操作周期的排放相关 OBD DTC 的处理过程。该处理方式也可应用于非排放相关的 OBD DTC，此处展示仅供一般参考。

@@ D.2.4#3 d69e873b
3、4、5、6 相关诊断监控器报告了足够数量、满足 DTC 失败判据的失败测试样本 → testFailed、testFailedThisMonitoringCycle、pendingDTC 和 testFailedSinceLastClear 位从 0 变为 1，表示已检测到故障，但该故障尚未在 2 个操作周期内得到确认   
7 相关诊断监控器报告了足够数量、满足 DTC 通过判据的通过测试样本 → testFailed 位从 1 变为 0，表示该故障当前未激活

@@ D.2.4#4 e50d553d
图 D.9 定义了一个两操作周期的排放相关 OBD DTC 示例。
<table><tr><td rowspan="9">Y 1 操作周期 0 1 8 0 1 B 0</td><td colspan="2">0</td><td colspan="4">操作周期 1</td><td colspan="2">停止 启动</td><td colspan="4">操作周期 2</td></tr><tr><td rowspan="2"></td><td rowspan="2"></td><td></td><td></td><td></td><td></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td></tr><tr><td></td><td></td><td></td><td></td></tr><tr><td rowspan="2">通过 testResult：无结果 失败</td><td rowspan="2"></td><td></td><td></td><td></td><td></td><td></td><td></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td></tr><tr><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td></tr><tr><td rowspan="2"></td><td rowspan="2">3</td></tr><tr><td></td><td></td><td>7</td><td>8</td><td></td><td>11</td><td></td><td></td><td>13</td></tr><tr><td rowspan="2">testFailed（位 0）</td><td rowspan="2"></td><td></td><td rowspan="2">4</td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2">9</td><td colspan="2" rowspan="2"></td><td colspan="2" rowspan="2">14</td><td rowspan="2"></td><td rowspan="2"></td></tr><tr><td></td><td></td></tr><tr><td rowspan="2">testFailedThis- OperationCycle（位 1）</td><td rowspan="2"></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td colspan="2"></td><td></td></tr><tr><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2">5</td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2"></td></tr><tr><td></td></tr><tr><td rowspan="2">confirmedDTC（位 3）</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td rowspan="2"></td><td rowspan="2"></td><td rowspan="2">15</td><td rowspan="2"></td></tr><tr><td>8</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr><tr><td rowspan="2">testNotCompleted- SinceLastClear（位 4）</td><td></td><td></td><td>1</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr><tr><td>8</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr><tr><td rowspan="2">testFailedSince-LastClear（位 5）</td><td></td><td></td><td></td><td>6</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr><tr><td>1 E 0</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr><tr><td rowspan="4">testNotCompleted- ThisOperationCycle（位 6）</td><td>80</td><td></td><td>2</td><td></td><td></td><td></td><td></td><td>10</td><td></td><td>12</td><td></td><td></td></tr><tr><td>1 0</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr><tr><td>2 1</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td rowspan="2">16</td><td></td></tr><tr><td>發</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr><tr><td rowspan="4">TripCounter</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr><tr><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr><tr><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr></table>

@@ D.2.4#5 b0985be3
制造商专用的位状态

@@ D.2.4#6 02ba236d
0 收到 ClearDiagnosticInformation → DTC 状态字节初始化。

@@ D.2.4#7 00e0cec8
1、2 相关诊断监控器报告了足够数量、满足 DTC 通过判据的通过测试样本 → testNotCompleted 位（位 4 和位 6）从 1 变为 0，表示自上次清除以来以及在操作周期 1 中，监控器已运行至完成并已达到 DTC 就绪状态

@@ D.2.4#8 22e28817
8 相关诊断监控器报告了足够数量、满足 DTC 失败判据的失败测试样本 → testFailed 位从 0 变为 1，表示在操作周期 1 中再次检测到故障

@@ D.2.4#9 d2978f08
9、10 操作周期 1 结束、操作周期 2 开始，testFailedthisOperationCycle 从 1 变为 0，testNotCompleteThisOperationCycle 从 0 变为 1；该复位是在操作周期的最末尾执行，还是在新循环开始后立即执行，由制造商规定

@@ D.2.4#10 e5871614
11 新的操作周期开始后，位 0 的状态沿用上一个操作周期的状态。

@@ D.2.4#11 754d49ac
12 新的操作周期开始后，相关诊断监控器报告了足够数量的通过

@@ D.2.4#12 569b42d8
测试样本，满足 DTC 通过判据 → testNotCompleteThisOperationCycle 位从 1 变为 0，表示在新的操作周期中监控器至少已运行至完成一次   
13、14 相关诊断监控器报告了足够数量、满足 DTC 失败判据的失败测试样本 → testFailed、testFailedThisMonitoringCycle 位从 0 变为 1，表示在新的操作周期中检测到了故障   
15 confirmedDTC 位从 0 变为 1，表示上一个操作周期中检测到的相关故障仍然存在   
16 在 DTC 状态变为 confirmedDTC 时，TripCounter 跃升为“2”，随后按照图 D.4 立即复位为“0”

@@ D.3.1#1 b080166c
本条规定与 ReadDTCInformation 服务一同使用的 DTCSeverityMask/DTCSeverity 参数的映射。每个服务器都应遵守表 D.11 所定义的、按位打包存储 DTC 严重度信息的约定。

@@ D.3.1#2 aa98dc78
DTCSeverityMask/DTCSeverity 字节包含 DTC 严重度信息和 DTC 类别信息。DTCSeverityMask/DTCSeverity 字节按表 D.11 的定义以 1 字节值报告。该 1 字节值中可选的高 3 位（位 7 至位 5）用于表示 DTC 严重度信息；如果服务器不支持，这些位应置为“0”。该 1 字节值中必备的低 5 位（位 4 至位 0）用于表示 DTC 类别信息。

@@ D.3.1#3 77b6ae9d
<table><tr><td rowspan=1 colspan=8>DTCSeverity 字节</td></tr><tr><td rowspan=1 colspan=1>位 7</td><td rowspan=1 colspan=1>位 6</td><td rowspan=1 colspan=1>位 5</td><td rowspan=1 colspan=1>位 4</td><td rowspan=1 colspan=1>位 3</td><td rowspan=1 colspan=1>位 2</td><td rowspan=1 colspan=1>位 1</td><td rowspan=1 colspan=1>位 0</td></tr><tr><td rowspan=1 colspan=3>DTC 严重度信息（可选）</td><td rowspan=1 colspan=5>DTC 类别信息</td></tr></table>

@@ D.3.2#1 0af09e66
DTC 严重度位定义规定了各位状态，用于报告建议系统（例如车辆）操作者采取的措施。表 D.12 定义了 DTC 严重度状态位。

@@ D.3.2#3 b0e714b4
<table><tr><td rowspan=1 colspan=1>位</td><td rowspan=1 colspan=1>描述</td><td rowspan=1 colspan=1>Cvt</td><td rowspan=1 colspan=1>助记符</td></tr><tr><td rowspan=1 colspan=1>5</td><td rowspan=1 colspan=1><b>maintenanceOnly</b><br>0 = 非 maintenanceOnly 严重度<br>1 = maintenanceOnly 严重度<br>该值表示该失效仅请求维护。</td><td rowspan=1 colspan=1>M</td><td rowspan=1 colspan=1>MO</td></tr><tr><td rowspan=1 colspan=1>6</td><td rowspan=1 colspan=1><b>checkAtNextHalt</b><br>0 = 不执行 checkAtNextHalt<br>1 = checkAtNextHalt<br>该值针对该失效表示需要在下次停车时检查车辆。</td><td rowspan=1 colspan=1>M</td><td rowspan=1 colspan=1>CHKANH</td></tr><tr><td rowspan=1 colspan=1>7</td><td rowspan=1 colspan=1><b>checkImmediately</b><br>0 = 不执行 checkImmediately<br>1 = checkImmediately<br>该值针对该失效表示需要立即检查车辆。</td><td rowspan=1 colspan=1>M</td><td rowspan=1 colspan=1>CHKI</td></tr></table>

@@ D.3.3#1 2b5312a4
DTC 类别定义适用于符合 VOBD GTR 的 OBD 系统。类别 A、B1、B2 或 C 是排放相关 DTC 的属性。这些属性按照 VOBD GTR 的要求，表征故障对排放或对 OBD 系统监控能力的影响。

@@ D.3.3#2 46d057e9
诊断请求中包含的 DTC 类别信息允许有多个位置为 1，以请求多个 DTC 类别的信息。诊断响应中包含的 DTC 类别信息应始终只有一个位置为 1。表 D.13 规定了 GTR DTC 类别定义（位 4 至位 0）。

@@ D.3.3#3 18ca75ed
<table><tr><td colspan="1" rowspan="1">位值</td><td colspan="1" rowspan="1">描述</td><td colspan="1" rowspan="1">Cvt</td><td colspan="1" rowspan="1">助记符</td></tr><tr><td colspan="1" rowspan="1">0</td><td colspan="1" rowspan="1"><b>DTCClass_0</b><br>DTCClass 0 表示未分类。如果响应消息中包含 DTCSeverity 但未报告 DTC 类别信息（例如 SAE J2012-DA 和本文件所定义的传统 DTC），应使用此类别。<br>位 = 0：对所报告的 DTC 禁用 DTCClass_0。<br>位 = 1：对所报告的 DTC 启用 DTCClass_0。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">DTCCLASS_0</td></tr><tr><td colspan="1" rowspan="1">1</td><td colspan="1" rowspan="1"><b>DTCClass_1</b><br>DTCClass_1 对应 GTR 模块 B 的 Class A 定义。<br>当假定相关 OBD 阈值限值（OTL）已被超过时，应将故障认定为 Class A。可以接受的是，发生此类故障时排放未必高于 OTL。<br>位 = 0：对所报告的 DTC 禁用 DTCClass_1。<br>位 = 1：对所报告的 DTC 启用 DTCClass_1。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">DTCCLASS_1</td></tr><tr><td colspan="1" rowspan="1">2</td><td colspan="1" rowspan="1">DTCClass_2</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">DTCCLASS_2</td></tr><tr><td colspan="1" rowspan="1"></td><td colspan="1" rowspan="1">DTCClass_2 对应 GTR 模块 B 的 Class B1 定义。<br>当存在可能导致排放高于 OTL 的情况、但无法估计其对排放的确切影响，因而实际排放视情况可能高于或低于 OTL 时，应将故障认定为 Class B1。Class B1 故障应包括限制 OBD 系统对 Class A 或 B1 故障实施监控能力的故障。<br>位 = 0：对所报告的 DTC 禁用 DTCClass_2。<br>位 = 1：对所报告的 DTC 启用 DTCClass_2。</td><td colspan="1" rowspan="1"></td><td colspan="1" rowspan="1"></td></tr><tr><td colspan="1" rowspan="1">3</td><td colspan="1" rowspan="1"><b>DTCClass_3</b><br>DTCClass_3 对应 GTR 模块 B 的 Class B2 定义。<br>当存在假定会影响排放、但影响程度不会超过 OTL 的情况时，应将故障认定为 Class B2。<br>限制 OBD 系统对 Class B2 故障实施监控能力的故障，应归入 Class B1 或 B2。<br>位 = 0：对所报告的 DTC 禁用 DTCClass_3。<br>位 = 1：对所报告的 DTC 启用 DTCClass_3。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">DTCCLASS_3</td></tr><tr><td colspan="1" rowspan="1">4</td><td colspan="1" rowspan="1"><b>DTCClass_4</b><br>DTCClass_4 对应 GTR 模块 B 的 Class C 定义。<br>当存在若受到监控则假定会影响排放、但影响程度不会超过法规排放限值的情况时，应将故障认定为 Class C。限制 OBD 系统对 Class C 故障实施监控能力的故障，应归入 Class B1 或 B2。<br>位 = 0：对所报告的 DTC 禁用 DTCClass_4。<br>位 = 1：对所报告的 DTC 启用 DTCClass_4。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">DTCCLASS_4</td></tr></table>

@@ D.4#1 6929401a
该参数值规定服务器所报告 DTC 的格式。一个给定的服务器应只支持一种 DTCFormatIdentifier。见表 D.14。

@@ D.4#2 1004a155
<table><tr><td colspan="1" rowspan="1">字节值</td><td colspan="1" rowspan="1">描述</td><td colspan="1" rowspan="1">Cvt</td><td colspan="1" rowspan="1">助记符</td></tr><tr><td colspan="1" rowspan="1">00₁₆</td><td colspan="1" rowspan="1"><b>SAE_J2012-DA_DTCFormat_00</b><br>该参数值标识服务器所报告的 DTC 格式为 SAE J2012-DA 规范所定义的格式。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">J2012-DADTCF00</td></tr><tr><td colspan="1" rowspan="1">01₁₆</td><td colspan="1" rowspan="1"><b>ISO_14229-1_DTCFormat</b><br>该参数值标识服务器所报告的 DTC 格式为本表中由参数 DTCAndStatusRecord 所定义的格式。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">14229-1DTCF</td></tr><tr><td colspan="1" rowspan="1">02₁₆</td><td colspan="1" rowspan="1"><b>SAE_J1939-73_DTCFormat</b><br>该参数值标识服务器所报告的 DTC 格式为 SAE J1939-73 所定义的格式。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">J1939-73DTCF</td></tr><tr><td colspan="1" rowspan="1">03₁₆</td><td colspan="1" rowspan="1"><b>ISO_11992-4_DTCFormat</b><br>该参数值标识服务器所报告的 DTC 格式为 ISO 11992-4 规范所定义的格式。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">11992-4DTCF</td></tr><tr><td colspan="1" rowspan="1">04₁₆</td><td colspan="1" rowspan="1"><b>SAE_J2012-DA_DTCFormat_04</b><br>该参数值标识服务器所报告的 DTC 格式为 SAE J2012-DA 规范所定义的格式。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">J2012-DADTCF04</td></tr><tr><td colspan="1" rowspan="1">05₁₆ 至 FF₁₆</td><td colspan="1" rowspan="1"><b>ISO/SAE reserved</b><br>本文件保留该取值，供将来定义。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">ISOSAERESRVD</td></tr></table>

@@ D.5#1 73fe6932
FunctionalGroupIdentifier 规定不同的功能系统组。在由许多不同服务器组成的电气架构中，该标识符用于区分测试设备发往不同功能系统组的命令。如果某服务器既实现了排放系统的软件，又实现了在 I/M 检测中可能被检查的其他系统的软件，那么只报告所请求功能系统组的 DTC 信息是很重要的。排放 I/M 检测不宜因另一个功能系统组（例如安全系统组）存储了 DTC 信息而判为不合格。

@@ D.5#2 a1ed4351
FunctionalGroupIdentifier 规定一个功能系统组，用于：

@@ D.5#3 7d767e49
— 从车辆请求 DTC 状态信息，以及

@@ D.5#4 78401fd8
— 清除车辆中的 DTC 信息。

@@ D.5#5 5bf19221
其主要目的是能够报告/清除特定于某个功能系统组的 DTC 信息。一个 ECU 可以属于多个功能系统组，例如排放系统、制动系统等。如果在排放检查与维护（I/M）检测期间报告了制动系统的 DTC，车辆不应因属于排放功能系统的 ECU 同时报告了制动功能系统 DTC 而被判定排放 I/M 检测不合格。

@@ D.5#6 44602fa0
表 D.15 规定了 FunctionalGroupIdentifier。

@@ D.5#7 98a31aec
<table><tr><td colspan="1" rowspan="1">字节值</td><td colspan="1" rowspan="1">描述</td><td colspan="1" rowspan="1">Cvt</td><td colspan="1" rowspan="1">助记符</td></tr><tr><td colspan="1" rowspan="1">00₁₆ 至 32₁₆</td><td colspan="1" rowspan="1"><b>ISO/SAE reserved</b><br>本文件保留该取值范围，供将来定义。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">ISOSAERESRVD</td></tr><tr><td colspan="1" rowspan="1">33₁₆</td><td colspan="1" rowspan="1"><b>Emissions-system group</b><br>该值标识服务器中的排放系统。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">EMSYSGRP</td></tr><tr><td colspan="1" rowspan="1">34₁₆ 至 CF₁₆</td><td colspan="1" rowspan="1"><b>ISO/SAE reserved</b><br>本文件保留该取值范围，供将来定义。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">ISOSAERESRVD</td></tr><tr><td colspan="1" rowspan="1">D0₁₆</td><td colspan="1" rowspan="1"><b>Safety-system group</b><br>该值标识服务器中的安全系统。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">SAFESYSGRP</td></tr><tr><td colspan="1" rowspan="1">D1₁₆ 至 DF₁₆</td><td colspan="1" rowspan="1"><b>Legislative system group</b><br>本文件保留该取值范围，供将来定义法规要求的组标识符。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">LEGSYSGRP</td></tr><tr><td colspan="1" rowspan="1">E0₁₆ 至 FD₁₆</td><td colspan="1" rowspan="1"><b>ISO/SAE reserved</b><br>本文件保留该取值范围，供将来定义。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">ISOSAERESRVD</td></tr><tr><td colspan="1" rowspan="1">FE₁₆</td><td colspan="1" rowspan="1"><b>VOBD system</b><br>该值标识 VOBD 系统设备。根据所实现的 VOBD 策略，可以只由网关、专用 VOBD ECU 或实现了 VOBD 功能的任何其他 ECU（例如发动机控制器）作出响应。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">VOBDSYSGRP</td></tr><tr><td colspan="1" rowspan="1">FF₁₆</td><td colspan="1" rowspan="1"><b>ISO/SAE reserved</b><br>本文件保留该取值范围，供将来定义。</td><td colspan="1" rowspan="1">M</td><td colspan="1" rowspan="1">ISOSAERESRVD</td></tr></table>

@@ D.6#1 9e6803bb
图 D.10 展示了非排放相关服务器的 DTC 故障检测计数器运作方式。

@@ D.6#4 e5c9b6be
3 故障检测计数器达到其最大值（127），表示故障状况已完全成熟；测试已报告失败结果，因此 testFailed、testFailedThisOperationCycle 和 testFailedSinceLastClear 位从 0 变为 1

@@ D.6#5 7f288224
4 ConfirmedDTC 位与 pendingDTC 位同时被置位（从 0 变为 1），因为本例针对的是确认阈值为 1 的非排放相关服务器/ECU

@@ D.6#6 e00572da
5 当测试的一个测试样本返回通过结果时，是否总是使故障检测计数器从 0 开始递减，由制造商规定（以确保在测试以失败完成之后，通过检测时间不会加倍）

@@ D.6#7 cb6a727b
6 由于监控器级使能条件未满足，与该测试相关的监控器不运行，因此会生成测试样本结果；当监控器使能条件再次满足时，是否将故障检测计数器复位为 0，由制造商规定

@@ D.6#8 71da5369
7 计数器在当前操作周期中再次达到其最小值（-128），因此 testFailed 位从 1 变为 0

@@ D.6#9 674b2fdb
8 新的操作周期开始后，与该测试相关的监控器尚未被使能，因此除与操作周期开始相关联的位以外，DTC 状态位均不变化；这些位最迟

@@ D.6#11 d9c29df6
在新的操作周期开始时被复位 9 新的操作周期开始后，计数器达到其最小值（-128），因此 testNotCompleteThisOperationCycle 位从 1 变为 0

@@ D.7#1 89f28133
本示例概述了 DTCAgingCounter 的运作方式，该计数器统计自故障最近一次失败以来的驾驶循环数。

@@ D.7#2 e0b5f8d9
图 D.11 规定了 DTCAgingCounter 示例。

@@ D.7#4 6908a0d9
**说明**

@@ D.7#5 6b6dfb37
1 在完成一个测试未失败的操作周期后，DTCAgingCounter 递增

@@ D.7#6 b1c0af34
2 在一个测试已完成且未失败的操作周期之后，pendingDTC 被置为零。如果 ECU 不支持下电序列（即点火开关关闭时立即断电），它将无法检测操作周期的结束。因此，在下一个

@@ D.7#7 b8e06689
操作周期开始时将 pendingDTC 位置为零也是有效的

@@ D.7#9 2bb02940
3 在完成一个测试未失败的操作周期后，DTCAgingCounter 递增

@@ D.7#10 990e0de5
4 由于在这些操作周期中测试未失败，DTCAgingCounter 继续递增

@@ D.7#11 395aca65
5 当老化判据完全满足时（例如 DTCAgingCounter 达到特定值），confirmedDTC 被置为零

@@ D.7#12 bf04dccd
6 DTCAgingCounter 达到最大值（例如 40），此时 confirmedDTC 位被清除

@@ D.7#13 7563cb12
7 testFailedSinceLastClear 位是否因老化判据或因故障存储器溢出而复位，由车辆制造商负责规定

@@ D.8#1 cfeb3611
**表 D.16 规定了 DTCExtendedDataRecordNumber 参数的取值范围和取值。**

@@ D.8#2 e41b7102
<table><tr><td rowspan=1 colspan=1>值</td><td rowspan=1 colspan=1>描述</td><td rowspan=1 colspan=1>Cvt</td><td rowspan=1 colspan=1>助记符</td></tr><tr><td rowspan=1 colspan=1>00₁₆</td><td rowspan=1 colspan=1><b>ISOSAEReserved</b><br>ISO/SAE 保留该值。</td><td rowspan=1 colspan=1>M</td><td rowspan=1 colspan=1>ISOSAERESRVD</td></tr><tr><td rowspan=1 colspan=1>01₁₆ 至 8F₁₆</td><td rowspan=1 colspan=1><b>vehicleManufacturerSpecific</b><br>该取值范围请求服务器报告车辆制造商专用的已存储 DTCExtendedDataRecord。</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>VMS</td></tr><tr><td rowspan=1 colspan=1>90₁₆ 至 9F₁₆</td><td rowspan=1 colspan=1><b>RegulatedEmissionsOBDDTCExtDataRecords</b><br>该取值范围请求服务器报告受法规约束的排放 OBD 已存储 DTCExtendedDataRecord。具体取值在 SAE J1979-DA 中规定。</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>REGEMISSOBD</td></tr><tr><td rowspan=1 colspan=1>A0₁₆ 至 EF₁₆</td><td rowspan=1 colspan=1><b>RegulatedDTCExtDataRecords</b><br>该取值范围请求服务器报告受法规约束的已存储 DTCExtendedDataRecord。</td><td rowspan=1 colspan=1>M</td><td rowspan=1 colspan=1>REGEMISSOBD</td></tr><tr><td rowspan=1 colspan=1>F0₁₆ 至 FD₁₆</td><td rowspan=1 colspan=1><b>ISOSAEReserved</b><br>ISO/SAE 保留该取值范围。</td><td rowspan=1 colspan=1>M</td><td rowspan=1 colspan=1>ISOSAERESRVD</td></tr><tr><td rowspan=1 colspan=1>FE₁₆</td><td rowspan=1 colspan=1><b>AllRegulatedEmissionsOBDDTCExtDataRecords</b><br>该值请求服务器报告所有受法规约束的排放 OBD 已存储 DTCExtendedDataRecord。</td><td rowspan=1 colspan=1>U</td><td rowspan=1 colspan=1>AREGEMISSOBD</td></tr><tr><td rowspan=1 colspan=1>FF₁₆</td><td rowspan=1 colspan=1><b>AllDTCExtDataRecords</b><br>该值请求服务器报告所有已存储 DTCExtendedDataRecord。</td><td rowspan=1 colspan=1>M</td><td rowspan=1 colspan=1>ADTCEXTDREC</td></tr></table>

@@ D.2#0 da39a3ee
=

@@ D.3#0 da39a3ee
=

