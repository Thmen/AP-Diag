@@ 12.3#0 da39a3ee
=

@@ 12.3.1#0 da39a3ee
=

@@ 12.3.2#0 da39a3ee
=

@@ 12.3.3.1#3 213d66cb
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59₁₆</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportNumberOfDTCByStatusMask<br>reportNumberOfDTCBySeverityMaskRecord ]</td><td>M</td><td>01₁₆<br>07₁₆</td><td>LEV_<br>RNODTCBSM<br>RNODTCBSMR</td></tr><tr><td>#3</td><td>DTCStatusAvailabilityMask</td><td>M</td><td>00₁₆ 至 FF₁₆</td><td>DTCSAM</td></tr><tr><td>#4</td><td>DTCFormatIdentifier = [<br>SAE_J2012-DA_DTCFormat_00<br>ISO_14229-1_DTCFormat<br>SAE_J1939-73_DTCFormat<br>ISO_11992-4_DTCFormat<br>SAE_J2012-DA_DTCFormat_04 ]</td><td>M</td><td>00₁₆<br>01₁₆<br>02₁₆<br>03₁₆<br>04₁₆</td><td>DTCFID_<br>J2012-DADTCF00<br>14229-1DTCF<br>J1939-73DTCF<br>11992-4DTCF<br>J2012-DADTCF04</td></tr><tr><td>#5<br>#6</td><td>DTCCount[] = [<br>DTCCountHighByte<br>DTCCountLowByte ]</td><td>M<br>M</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCC_<br>DTCCHB<br>DTCCLB</td></tr></table>

@@ 12.3.3.1#6 9bb3039d
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59₁₆</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportDTCByStatusMask<br>reportSupportedDTCs<br>reportFirstTestFailedDTC<br>reportFirstConfirmedDTC<br>reportMostRecentTestFailedDTC<br>reportMostRecentConfirmedDTC<br>reportDTCWithPermanentStatus ]</td><td>M</td><td>02₁₆<br>0A₁₆<br>0B₁₆<br>0C₁₆<br>0D₁₆<br>0E₁₆<br>15₁₆</td><td>LEV_<br>RDTCBSM<br>RSUPDTC<br>RFTFDTC<br>RFCDTC<br>RMRTFDTC<br>RMRCDTC<br>RDTCWPS</td></tr><tr><td>#3</td><td>DTCStatusAvailabilityMask</td><td>M</td><td>00₁₆ 至 FF₁₆</td><td>DTCSAM</td></tr><tr><td>#4<br>#5<br>#6<br>#7<br>#8<br>#9<br>#10<br>#11<br>:<br>#n-3<br>#n-2<br>#n-1<br>#n</td><td>DTCAndStatusRecord[] = [<br>DTCHighByte#1<br>DTCMiddleByte#1<br>DTCLowByte#1<br>statusOfDTC#1<br>DTCHighByte#2<br>DTCMiddleByte#2<br>DTCLowByte#2<br>statusOfDTC#2<br>:<br>DTCHighByte#m<br>DTCMiddleByte#m<br>DTCLowByte#m<br>statusOfDTC#m ]</td><td>C1<br>C1<br>C1<br>C1<br>C2<br>C2<br>C2<br>C2<br>:<br>C2<br>C2<br>C2<br>C2</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC<br>:<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td colspan=5>C1：仅当有 DTC 信息可供报告时，才存在该参数。<br>C2：仅当 reportType = reportSupportedDTCs、reportDTCByStatusMask、reportDTCWithPermanentStatus，且有多于一条 DTC 信息可供报告时，才存在该参数。</td></tr></table>

@@ 12.3.3.1#8 9a8eaf5f
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59₁₆</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportDTCSnapshotIdentification ]</td><td>M</td><td>03₁₆</td><td>LEV_<br>RDTCSSI</td></tr><tr><td>#3<br>#4<br>#5</td><td>DTCRecord[]#1 = [<br>DTCHighByte#1<br>DTCMiddleByte#1<br>DTCLowByte#1 ]</td><td>C1<br>C1<br>C1</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB</td></tr><tr><td>#6</td><td>DTCSnapshotRecordNumber#1</td><td>C1</td><td>00₁₆ 至 FF₁₆</td><td>DTCSSRN</td></tr><tr><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td></tr><tr><td>#n-3<br>#n-2<br>#n-1</td><td>DTCRecord[]#m = [<br>DTCHighByte#m<br>DTCMiddleByte#m<br>DTCLowByte#m ]</td><td>C2<br>C2<br>C2</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB</td></tr><tr><td>#n</td><td>DTCSnapshotRecordNumber#m</td><td>C2</td><td>00₁₆ 至 FF₁₆</td><td>DTCSSRN</td></tr><tr><td colspan=5>C1：仅当至少有一条 DTCSnapshot 记录可供报告时，才存在 DTCRecord 和 DTCSnapshotRecordNumber 参数。<br>C2：仅当有多于一条 DTCSnapshot 记录可供报告时，才存在 DTCRecord 和 DTCSnapshotRecordNumber 参数。<br>（以上表注在转换文本中缺失，按 PDF 补出）</td></tr></table>

@@ 12.3.3.1#11 d9692027
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59₁₆</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportDTCSnapshotRecordByDTCNumber ]</td><td>M</td><td>04₁₆</td><td>LEV_<br>RDTCSSBDTC</td></tr><tr><td>#3<br>#4<br>#5<br>#6</td><td>DTCAndStatusRecord[] = [<br>DTCHighByte<br>DTCMiddleByte<br>DTCLowByte<br>statusOfDTC ]</td><td>M<br>M<br>M<br>M</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td>#7</td><td>DTCSnapshotRecordNumber#1</td><td>C1</td><td>00₁₆ 至 FF₁₆</td><td>DTCSSRN</td></tr><tr><td>#8</td><td>DTCSnapshotRecordNumberOfIdentifiers#1</td><td>C1</td><td>00₁₆ 至 FF₁₆</td><td>DTCSSRNI</td></tr><tr><td>#9<br>#10<br>#11<br>:<br>#11+(p-1)<br>:<br>#r-(m-1)-2<br>#r-(m-1)-1<br>#r-(m-1)<br>:<br>#r</td><td>DTCSnapshotRecord[]#1 = [<br>dataIdentifier#1 byte#1 (MSB)<br>dataIdentifier#1 byte#2 (LSB)<br>snapshotData#1 byte#1<br>:<br>snapshotData#1 byte#p<br>:<br>dataIdentifier#w byte#1 (MSB)<br>dataIdentifier#w byte#2 (LSB)<br>snapshotData#w byte#1<br>:<br>snapshotData#w byte#m ]</td><td>C1<br>C1<br>C1<br>C1<br>C1<br>:<br>C2<br>C2<br>C2<br>C2<br>C2</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆</td><td>DTCSSR_<br>DIDB11<br>DIDB12<br>SSD11<br>:<br>SSD1p<br>:<br>DIDB21<br>DIDB22<br>SSD21<br>:<br>SSD2m</td></tr><tr><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td></tr><tr><td>#t</td><td>DTCSnapshotRecordNumber#x</td><td>C3</td><td>00₁₆ 至 FF₁₆</td><td>DTCSSRN</td></tr><tr><td>#t+1</td><td>DTCSnapshotRecordNumberOfIdentifiers#x</td><td>C3</td><td>00₁₆ 至 FF₁₆</td><td>DTCSSRNI</td></tr><tr><td>#t+2<br>#t+3<br>#t+5<br>:<br>#t+5+(p-1)<br>:<br>#n-(u-1)-2<br>#n-(u-1)-1<br>#n-(u-1)<br>:<br>#n</td><td>DTCSnapshotRecord[]#x = [<br>dataIdentifier#1 byte#1 (MSB)<br>dataIdentifier#1 byte#2 (LSB)<br>snapshotData#1 byte#1<br>:<br>snapshotData#1 byte#p<br>:<br>dataIdentifier#w byte#1 (MSB)<br>dataIdentifier#w byte#2 (LSB)<br>snapshotData#w byte#1<br>:<br>snapshotData#w byte#u ]</td><td>C3<br>C3<br>C3<br>C3<br>C3<br>:<br>C4<br>C4<br>C4<br>C4<br>C4</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆</td><td>DTCSSR_<br>DIDB11<br>DIDB12<br>SSD11<br>:<br>SSD1p<br>:<br>DIDB21<br>DIDB22<br>SSD21<br>:<br>SSD2u</td></tr><tr><td colspan=5>C1：仅当至少有一条 DTCSnapshot 记录可供报告时，才存在 DTCSnapshotRecordNumber 以及 DTCSnapshotRecord 参数中的第一个 dataIdentifier/snapshotData 组合。<br>C2/C4：单个 DTCSnapshotRecord 中允许存在多个 dataIdentifier/snapshotData 组合。例如，当单个 dataIdentifier 只引用数据的一个组成部分时，就可能出现这种情况。当 dataIdentifier 引用一个数据块时，可以使用单个 dataIdentifier/snapshotData 组合。<br>C3：仅当请求报告所有记录（请求中 DTCSnapshotRecordNumber 置为 FF₁₆）且有多于一条记录可供报告时，才存在 DTCSnapshotRecordNumber 以及 DTCSnapshotRecord 参数中的第一个 dataIdentifier/snapshotData 组合。</td></tr></table>

@@ 12.3.3.1#12 861ca3fc
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59₁₆</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportDTCStoredDataByRecordNumber ]</td><td>M</td><td>05₁₆</td><td>LEV_<br>RDTCSDBRN</td></tr><tr><td>#3</td><td>DTCStoredDataRecordNumber#1</td><td>M</td><td>00₁₆ 至 FF₁₆</td><td>DTCSDRN</td></tr><tr><td>#4<br>#5<br>#6<br>#7</td><td>DTCAndStatusRecord[]#1 = [<br>DTCHighByte<br>DTCMiddleByte<br>DTCLowByte<br>statusOfDTC ]</td><td>C1<br>C1<br>C1<br>C1</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td>#8</td><td>DTCStoredDataRecordNumberOfIdentifiers#1</td><td>C1</td><td>00₁₆ 至 FF₁₆</td><td>DTCSDRNI</td></tr><tr><td>#9<br>#10<br>#11<br>:<br>#11+(p-1)<br>:<br>#r-(m-1)-2<br>#r-(m-1)-1<br>#r-(m-1)<br>:<br>#r</td><td>DTCStoredDataRecord[]#1 = [<br>dataIdentifier#1 byte#1 (MSB)<br>dataIdentifier#1 byte#2 (LSB)<br>DTCstoredData#1 byte#1<br>:<br>DTCstoredData#1 byte#p<br>:<br>dataIdentifier#w byte#1 (MSB)<br>dataIdentifier#w byte#2 (LSB)<br>DTCstoredData#w byte#1<br>:<br>DTCstoredData#w byte#m ]</td><td>C1<br>C1<br>C1<br>:<br>C1<br>:<br>C2<br>C2<br>C2<br>:<br>C2</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆</td><td>DTCSDR_<br>DIDB11<br>DIDB12<br>DSD11<br>:<br>DSD1p<br>:<br>DIDB21<br>DIDB22<br>DSD21<br>:<br>DSD2m</td></tr><tr><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td></tr><tr><td>#t</td><td>DTCStoredDataRecordNumber#x</td><td>C3</td><td>00₁₆ 至 FF₁₆</td><td>DTCSDRN</td></tr><tr><td>#t+1<br>#t+2<br>#t+3<br>#t+4</td><td>DTCAndStatusRecord[]#x = [<br>DTCHighByte<br>DTCMiddleByte<br>DTCLowByte<br>statusOfDTC ]</td><td>C3<br>C3<br>C3<br>C3</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td>#t+5</td><td>DTCStoredDataRecordNumberOfIdentifiers#x</td><td>C3</td><td>00₁₆ 至 FF₁₆</td><td>DTCSDRNI</td></tr><tr><td>#t+6<br>#t+7<br>#t+8<br>:<br>#t+8+(p-1)<br>:<br>#n-(u-1)-2<br>#n-(u-1)-1<br>#n-(u-1)<br>:<br>#n</td><td>DTCStoredDataRecord[]#x = [<br>dataIdentifier#1 byte#1 (MSB)<br>dataIdentifier#1 byte#2 (LSB)<br>DTCstoredData#1 byte#1<br>:<br>DTCstoredDataa#1 byte#p<br>:<br>dataIdentifier#w byte#1 (MSB)<br>dataIdentifier#w byte#2 (LSB)<br>DTCstoredData#w byte#1<br>:<br>DTCstoredData#w byte#u ]</td><td>C3<br>C3<br>C3<br>:<br>C3<br>:<br>C4<br>C4<br>C4<br>:<br>C4</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆</td><td>DTCSDR_<br>DIDB11<br>DIDB12<br>DSD11<br>:<br>DSD1p<br>:<br>DIDB21<br>DIDB22<br>DSD21<br>:<br>DSD2u</td></tr><tr><td colspan=5>C1：仅当至少有一条 DTCStoredData 记录可供报告时，才存在 DTCAndStatusRecord 以及 DTCStoredDataRecord 参数中的第一个 dataIdentifier/DTCStoredData 组合。<br>C2/C4：单个 DTCStoredDataRecord 中允许存在多个 dataIdentifier/DTCStoredData 组合。例如，当单个 dataIdentifier 只引用数据的一个组成部分时，就可能出现这种情况。当 dataIdentifier 引用一个数据块时，可以使用单个 dataIdentifier/DTCStoredData 组合。<br>C3：仅当请求报告所有记录（请求中 DTCStoredDataRecordNumber 置为 FF₁₆）且有多于一条记录可供报告时，才存在 DTCStoredDataRecordNumber、DTCAndStatusRecord 以及 DTCStoredDataRecord 参数中的第一个 dataIdentifier/DTCStoredData 组合。</td></tr></table>

@@ 12.3.3.1#17 046c011c
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59₁₆</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportDTCExtDataRecordByDTCNumber ]</td><td>M</td><td>06₁₆</td><td>LEV_<br>RDTCEDRBD</td></tr><tr><td>#3<br>#4<br>#5<br>#6</td><td>DTCAndStatusRecord[] = [<br>DTCHighByte<br>DTCMiddleByte<br>DTCLowByte<br>statusOfDTC ]</td><td>M<br>M<br>M<br>M</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td>#7</td><td>DTCExtDataRecordNumber#1</td><td>C1</td><td>00₁₆ 至 FD₁₆</td><td>DTCEDRN</td></tr><tr><td>#8<br>:<br>#8+(p-1)</td><td>DTCExtDataRecord[]#1 = [<br>extendedData#1 byte#1<br>:<br>extendedData#1 byte#p ]</td><td>C1<br>C1<br>C1</td><td>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆</td><td>DTCSSR_<br>EDD11<br>:<br>EDD1p</td></tr><tr><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td></tr><tr><td>#t</td><td>DTCExtDataRecordNumber#x</td><td>C2</td><td>00₁₆ 至 FD₁₆</td><td>DTCEDRN</td></tr><tr><td>#t+1<br>:<br>#t+1+(q-1)</td><td>DTCExtDataRecord[]#x = [<br>extendedData#x byte#1<br>:<br>extendedData#x byte#q ]</td><td>C2<br>C2<br>C2</td><td>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆</td><td>DTCSSR_<br>EDDx1<br>:<br>EDDxq</td></tr><tr><td colspan=5>C1：仅当至少有一条 DTCExtDataRecord 可供报告时，才存在 DTCExtDataRecordNumber 以及 DTCExtDataRecord 参数中的 extendedData。<br>C2：仅当请求报告所有记录（请求中 DTCExtDataRecordNumber 置为 FE₁₆ 或 FF₁₆）且有多于一条记录可供报告时，才存在 DTCExtDataRecordNumber 以及 DTCExtDataRecord 参数中的 extendedData。</td></tr></table>

@@ 12.3.3.1#20 d0438dd3
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59₁₆</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportDTCBySeverityMaskRecord<br>reportSeverityInformationOfDTC ]</td><td>M</td><td>08₁₆<br>09₁₆</td><td>LEV_<br>RDTCBSMR<br>RSIODTC</td></tr><tr><td>#3</td><td>DTCStatusAvailabilityMask</td><td>M</td><td>00₁₆ 至 FF₁₆</td><td>DTCSAM</td></tr><tr><td>#4<br>#5<br>#6<br>#7<br>#8<br>#9<br>:<br>#n-5<br>#n-4<br>#n-3<br>#n-2<br>#n-1<br>#n</td><td>DTCAndSeverityRecord[] = [<br>DTCSeverity#1<br>DTCFunctionalUnit#1<br>DTCHighByte#1<br>DTCMiddleByte#1<br>DTCLowByte#1<br>statusOfDTC#1<br>:<br>DTCSeverity#m<br>DTCFunctionalUnit#m<br>DTCHighByte#m<br>DTCMiddleByte#m<br>DTCLowByte#m<br>statusOfDTC#m ]</td><td>C1<br>C1<br>C1<br>C1<br>C1<br>C1<br>:<br>C2<br>C2<br>C2<br>C2<br>C2<br>C2</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCS<br>DTCFU<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC<br>:<br>DTCS<br>DTCFU<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td colspan=5>C1：对于 reportDTCBySeverityMaskRecord，若至少有一个 DTC 与客户端定义的 DTC 严重性掩码相匹配，则应存在该参数。对于 reportSeverityInformationOfDTC，若服务器支持请求消息中指定的 DTC，则应存在该参数。<br>C2：仅当 reportType = reportDTCBySeverityMaskRecord 时才存在该参数记录。若有多于一个 DTC 与客户端定义的 DTC 严重性掩码相匹配，则应存在该参数记录。</td></tr></table>

@@ 12.3.3.1#23 f290db98
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59₁₆</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportDTCFaultDetectionCounter ]</td><td>M</td><td>14₁₆</td><td>LEV_<br>RDTCFDC</td></tr><tr><td>#3<br>#4<br>#5<br>#6<br>#7<br>#8<br>#9<br>#10<br>:<br>#n-3<br>#n-2<br>#n-1<br>#n</td><td>DTCFaultDetectionCounterRecord[] = [<br>DTCHighByte#1<br>DTCMiddleByte#1<br>DTCLowByte#1<br>DTCFaultDetectionCounter#1<br>DTCHighByte#2<br>DTCMiddleByte#2<br>DTCLowByte#2<br>DTCFaultDetectionCounter#2<br>:<br>DTCHighByte#m<br>DTCMiddleByte#m<br>DTCLowByte#m<br>DTCFaultDetectionCounter#m ]</td><td>C1<br>C1<br>C1<br>C1<br>C2<br>C2<br>C2<br>C2<br>:<br>C2<br>C2<br>C2<br>C2</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>01₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>01₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>01₁₆ 至 FF₁₆</td><td>DTCFDCR_<br>DTCHB<br>DTCMB<br>DTCLB<br>DTCFDC<br>DTCHB<br>DTCLB<br>DTCFT<br>DTCFDC<br>:<br>DTCHB<br>DTCMB<br>DTCLB<br>DTCFDC</td></tr><tr><td colspan=5>C1：仅当至少有一个 DTC 的 DTCFaultDetectionCounter 为小于 7F₁₆ 的正值时，才存在该参数。<br>C2：仅当有多于一个 DTC 的 DTCFaultDetectionCounter 为小于 7F₁₆ 的正值时，才存在该参数记录。</td></tr></table>

@@ 12.3.3.1#25 e8348049
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59₁₆</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportDTCExtDataRecordByRecordNumber ]</td><td>M</td><td>16₁₆</td><td>LEV_<br>RDTCEDRBR</td></tr><tr><td>#3</td><td>DTCExtDataRecordNumber</td><td>M</td><td>00₁₆ 至 EF₁₆</td><td>DTCEDRN</td></tr><tr><td>#4<br>#5<br>#6<br>#7</td><td>DTCAndStatusRecord[]#1 = [<br>DTCHighByte<br>DTCMiddleByte<br>DTCLowByte<br>statusOfDTC ]</td><td>C1<br>C1<br>C1<br>C1</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td>#8<br>:<br>#8+(p-1)</td><td>DTCExtDataRecord[]#1 = [<br>extendedData#1 byte#1<br>:<br>extendedData#1 byte#p ]</td><td>C1<br>:<br>C1</td><td>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆</td><td>DTCEDR_<br>EDD11<br>:<br>EDD1p</td></tr><tr><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td></tr><tr><td>#t<br>#t+1<br>#t+2<br>#t+3</td><td>DTCAndStatusRecord[]#x = [<br>DTCHighByte<br>DTCMiddleByte<br>DTCLowByte<br>statusOfDTC ]</td><td>C2<br>C2<br>C2<br>C2</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCSSR</td></tr><tr><td>#t+4<br>:<br>#t+4+(p-1)</td><td>DTCExtDataRecord[]#x = [<br>extendedData#x byte#1<br>:<br>extendedData#x byte#p ]</td><td>C2<br>:<br>C2</td><td>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆</td><td>DTCEDR_<br>EDDx1<br>:<br>EDDxp</td></tr><tr><td colspan=5>C1：仅当至少有一条 DTCExtDataRecord 可供报告时，才存在 DTCAndStatusRecord 和 DTCExtDataRecord 参数。<br>C2：仅当有多于一条 DTCExtDataRecord 可供报告时，才存在 DTCAndStatusRecord 和 DTCExtDataRecord 参数。<br>（以上表注在转换文本中缺失，按 PDF 补出）</td></tr></table>

注：由实现者规定响应长度不得超过所用诊断通信所能承载的长度。（该注在转换文本中缺失，按 PDF 补出）

@@ 12.3.3.1#26 7dff285d
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportUserDefMemoryDTCByStatusMask ]</td><td>M</td><td>17</td><td>LEV_<br>RUDMDTCBSM</td></tr><tr><td>#3</td><td>MemorySelection</td><td>M</td><td>00₁₆ 至 FF₁₆</td><td>MEMYS</td></tr><tr><td>#4</td><td>DTCStatusAvailabilityMask</td><td>M</td><td>00₁₆ 至 FF₁₆</td><td>DTCSAM</td></tr><tr><td>#5<br>#6<br>#7<br>#8<br>#9<br>#10<br>#11<br>#12<br>:<br>#n-3<br>#n-2<br>#n-1<br>#n</td><td>DTCAndStatusRecord[] = [<br>DTCHighByte#1<br>DTCMiddleByte#1<br>DTCLowByte#1<br>statusOfDTC#1<br>DTCHighByte#2<br>DTCMiddleByte#2<br>DTCLowByte#2<br>statusOfDTC#2<br>:<br>DTCHighByte#m<br>DTCMiddleByte#m<br>DTCLowByte#m<br>statusOfDTC#m ]</td><td>C1<br>C1<br>C1<br>C1<br>C2<br>C2<br>C2<br>C2<br>:<br>C2<br>C2<br>C2<br>C2</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC<br>:<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td colspan=5>C1：仅当有 DTC 信息可供报告时，才存在该参数。<br>C2：仅当有多于一条 DTC 信息可供报告时，才存在该参数。</td></tr></table>

@@ 12.3.3.1#30 6e3e6bc2
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59₁₆</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportUserDefMemoryDTCSnapshotRecordByDTCNumber ]</td><td>M</td><td>18₁₆</td><td>LEV_<br>RUDMDTCSSBDTC</td></tr><tr><td>#3</td><td>MemorySelection</td><td>M</td><td>00₁₆-FF₁₆</td><td>MEMYS</td></tr><tr><td>#4<br>#5<br>#6<br>#7</td><td>DTCAndStatusRecord[] = [<br>DTCHighByte<br>DTCMiddleByte<br>DTCLowByte<br>statusOfDTC ]</td><td>M<br>M<br>M<br>M</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td>#8</td><td>UserDefDTCSnapshotRecordNumber#1</td><td>C1</td><td>00₁₆ 至 FF₁₆</td><td>UDDTCSSRN</td></tr><tr><td>#9</td><td>DTCSnapshotRecordNumberOfIdentifiers#1</td><td>C1</td><td>00₁₆ 至 FF₁₆</td><td>DTCSSRNI</td></tr><tr><td>#10<br>#11<br>#12<br>:<br>#12+(p-1)<br>:<br>#r-(m-1)-2<br>#r-(m-1)-1<br>#r-(m-1)<br>:<br>#r</td><td>DTCSnapshotRecord[]#1 = [<br>dataIdentifier#1 byte#1 (MSB)<br>dataIdentifier#1 byte#2 (LSB)<br>snapshotData#1 byte#1<br>:<br>snapshotData#1 byte#p<br>:<br>dataIdentifier#w byte#1 (MSB)<br>dataIdentifier#w byte#2 (LSB)<br>snapshotData#w byte#1<br>:<br>snapshotData#w byte#m ]</td><td>C1<br>C1<br>C1<br>C1<br>C1<br>:<br>C2<br>C2<br>C2<br>C2<br>C2</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆</td><td>DTCSSR_<br>DIDB11<br>DIDB12<br>SSD11<br>:<br>SSD1p<br>:<br>DIDB21<br>DIDB22<br>SSD21<br>:<br>SSD2m</td></tr><tr><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td></tr><tr><td>#t</td><td>UserDefDTCSnapshotRecordNumber#x</td><td>C3</td><td>00₁₆ 至 FF₁₆</td><td>UDDTCSSRN</td></tr><tr><td>#t+1</td><td>DTCSnapshotRecordNumberOfIdentifiers#x</td><td>C3</td><td>00₁₆ 至 FF₁₆</td><td>DTCSSRNI</td></tr><tr><td>#t+2<br>#t+3<br>#t+5<br>:<br>#t+5+(p-1)<br>:<br>#n-(u-1)-2<br>#n-(u-1)-1<br>#n-(u-1)<br>:<br>#n</td><td>DTCSnapshotRecord[]#x = [<br>dataIdentifier#1 byte#1 (MSB)<br>dataIdentifier#1 byte#2 (LSB)<br>snapshotData#1 byte#1<br>:<br>snapshotData#1 byte#p<br>:<br>dataIdentifier#w byte#1 (MSB)<br>dataIdentifier#w byte#2 (LSB)<br>snapshotData#w byte#1<br>:<br>snapshotData#w byte#u ]</td><td>C3<br>C3<br>C3<br>C3<br>C3<br>:<br>C4<br>C4<br>C4<br>C4<br>C4</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆</td><td>DTCSSR_<br>DIDB11<br>DIDB12<br>SSD11<br>:<br>SSD1p<br>:<br>DIDB21<br>DIDB22<br>SSD21<br>:<br>SSD2u</td></tr><tr><td colspan=5>C1：仅当至少有一条 DTCSnapshot 记录可供报告时，才存在 UserDefDTCSnapshotRecordNumber 以及 DTCSnapshotRecord 参数中的第一个 dataIdentifier/snapshotData 组合。<br>C2/C4：单个 DTCSnapshotRecord 中允许存在多个 dataIdentifier/snapshotData 组合。例如，当单个 dataIdentifier 只引用数据的一个组成部分时，就可能出现这种情况。当 dataIdentifier 引用一个数据块时，可以使用单个 dataIdentifier/snapshotData 组合。<br>C3：仅当请求报告所有记录（请求中 UserDefDTCSnapshotRecordNumber 置为 FF₁₆）且有多于一条记录可供报告时，才存在 UserDefDTCSnapshotRecordNumber 以及 DTCSnapshotRecord 参数中的第一个 dataIdentifier/snapshotData 组合。<br>（C2/C4 后半部分及 C3 在转换文本中缺失，按 PDF 补出）</td></tr></table>

@@ 12.3.3.1#32 9b175ef3
表 330 规定了该 SubFunction 参数对应的肯定响应消息格式。
<p class="caption" id="tbl-330">Table 330 — Response message definition - SubFunction = reportUserDefMemoryDTCExtDataRecordByDTCNumber</p>
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59₁₆</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportUserDefMemoryDTCExtDataRecordByDTCNumber ]</td><td>M</td><td>19₁₆</td><td>LEV_<br>RUDMDTCEDRBDN</td></tr><tr><td>#3</td><td>MemorySelection</td><td>M</td><td>00₁₆-FF₁₆</td><td>MEMYS</td></tr><tr><td>#4<br>#5<br>#6<br>#7</td><td>DTCAndStatusRecord[] = [<br>DTCHighByte<br>DTCMiddleByte<br>DTCLowByte<br>statusOfDTC ]</td><td>M<br>M<br>M<br>M</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td>#8</td><td>DTCExtDataRecordNumber#1</td><td>C1</td><td>00₁₆-FE₁₆</td><td>DTCEDRN</td></tr><tr><td>#9<br>:<br>#9+(p-1)</td><td>DTCExtDataRecord[]#1 = [<br>extendedData#1 byte#1<br>:<br>extendedData#1 byte#p ]</td><td>C1<br>C1<br>C1</td><td>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆</td><td>DTCSSR_<br>EDD11<br>:<br>EDD1p</td></tr><tr><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td></tr><tr><td>#t+1<br>:<br>#t+1+(q-1)</td><td>DTCExtDataRecord[]#x = [<br>extendedData#x byte#1<br>:<br>extendedData#x byte#q ]</td><td>C2<br>C2<br>C2</td><td>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆</td><td>DTCSSR_<br>EDDx1<br>:<br>EDDxq</td></tr><tr><td colspan=5>C1：仅当至少有一条 DTCExtDataRecord 可供报告时，才存在 DTCExtDataRecordNumber 以及 DTCExtDataRecord 参数中的 extendedData。<br>C2：仅当请求报告所有记录（请求中 DTCExtDataRecordNumber 置为 FE₁₆ 或 FF₁₆）且有多于一条记录可供报告时，才存在 DTCExtDataRecordNumber 以及 DTCExtDataRecord 参数中的 extendedData。</td></tr></table>

@@ 12.3.3.1#34 71ed8f46
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59₁₆</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportSupportedDTCExtDataRecord ]</td><td>M</td><td>1A₁₆</td><td>LEV_<br>RDTCEDI</td></tr><tr><td>#3</td><td>DTCStatusAvailabilityMask</td><td>M</td><td>00₁₆ 至 FF₁₆</td><td>DTCSAM</td></tr><tr><td>#4</td><td>DTCExtDataRecordNumber</td><td>C1</td><td>01₁₆ 至 FD₁₆</td><td>DTCEDRN</td></tr><tr><td>#5<br>#6<br>#7<br>#8</td><td>DTCAndStatusRecord[]#1 = [<br>DTCHighByte#1<br>DTCMiddleByte#1<br>DTCLowByte#1<br>statusOfDTC#1 ]</td><td>C1<br>C1<br>C1<br>C1</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td></tr><tr><td>#n-3<br>#n-2<br>#n-1<br>#n</td><td>DTCAndStatusRecord[]#m = [<br>DTCHighByte#m<br>DTCMiddleByte#m<br>DTCLowByte#m<br>statusOfDTC#m ]</td><td>C2<br>C2<br>C2<br>C2</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td colspan=5>C1：若至少有一个 DTC 支持该 DTCExtendedDataRecord，则应存在该参数。<br>C2：仅当有多于一个 DTC 支持该 DTCExtendedDataRecord 时，才存在该参数记录。</td></tr></table>

@@ 12.3.3.1#37 ee7a7d62
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59₁₆</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportWWHOBDDTCByMaskRecord ]</td><td>M</td><td>42₁₆</td><td>LEV_<br>RWWHOBDDTCBSMR</td></tr><tr><td>#3</td><td>FunctionalGroupIdentifier</td><td>M</td><td>00₁₆ 至 FE₁₆</td><td>FGID</td></tr><tr><td>#4</td><td>DTCStatusAvailabilityMask</td><td>M</td><td>00₁₆ 至 FF₁₆</td><td>DTCSAM</td></tr><tr><td>#5</td><td>DTCSeverityAvailabilityMask</td><td>M</td><td>00₁₆ 至 FF₁₆</td><td>DTCSVAM</td></tr><tr><td>#6</td><td>DTCFormatIdentifier = [<br>SAE_J2012-DA_DTCFormat_04<br>SAE_J1939-73_DTCFormat ]</td><td>M</td><td>04₁₆<br>02₁₆</td><td>DTCFID_<br>J2012-DADTCF04<br>J1939-73DTCF</td></tr><tr><td>#7<br>#8<br>#9<br>#10<br>#11<br>:<br>#n-4<br>#n-3<br>#n-2<br>#n-1<br>#n</td><td>DTCAndSeverityRecord[] = [<br>DTCSeverity#1<br>DTCHighByte#1 (MSB)<br>DTCMiddleByte#1<br>DTCLowByte#1<br>statusOfDTC#1<br>:<br>DTCSeverity#m<br>DTCHighByte#m (MSB)<br>DTCMiddleByte#m<br>DTCLowByte#m<br>statusOfDTC#m ]</td><td>C1<br>C1<br>C1<br>C1<br>C1<br>:<br>C2<br>C2<br>C2<br>C2<br>C2</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCS<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC<br>:<br>DTCS<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td colspan=5>C1：仅当有 DTC 信息可供报告时，才存在该参数。<br>C2：仅当有多于一条 DTC 信息可供报告时，才存在该参数。</td></tr></table>

@@ 12.3.3.1#39 5bd2d6d1
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59₁₆</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportWWHOBDDTCWithPermanentStatus ]</td><td>M</td><td>55₁₆</td><td>LEV_<br>RWWHOBDDTCWPS</td></tr><tr><td>#3</td><td>FunctionalGroupIdentifier</td><td>M</td><td>00₁₆ 至 FE₁₆</td><td>FGID</td></tr><tr><td>#4</td><td>DTCStatusAvailabilityMask</td><td>M</td><td>00₁₆ 至 FF₁₆</td><td>DTCSAM</td></tr><tr><td>#5</td><td>DTCFormatIdentifier = [<br>SAE_J2012-DA_DTCFormat_04<br>SAE_J1939-73_DTCFormat ]</td><td>M</td><td>04₁₆<br>02₁₆</td><td>DTCFID_<br>J2012-DADTCF04<br>J1939-73DTCF</td></tr><tr><td>#6<br>#7<br>#8<br>#9<br>:<br>#n-3<br>#n-2<br>#n-1<br>#n</td><td>DTCAndStatusRecord[] = [<br>DTCHighByte#1 (MSB)<br>DTCMiddleByte#1<br>DTCLowByte#1<br>statusOfDTC#1<br>:<br>DTCHighByte#m (MSB)<br>DTCMiddleByte#m<br>DTCLowByte#m<br>statusOfDTC#m ]</td><td>C1<br>C1<br>C1<br>C1<br>:<br>C2<br>C2<br>C2<br>C2</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC<br>:<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td colspan=5>C1：仅当有 DTC 信息可供报告时，才存在该参数。<br>C2：仅当有多于一条 DTC 信息可供报告时，才存在该参数。</td></tr></table>

@@ 12.3.3.1#42 2aeb63f0
<table><tr><td>A_Data 字节</td><td>参数名</td><td>Cvt</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td>ReadDTCInformation 响应 SID</td><td>M</td><td>59₁₆</td><td>RDTCIPR</td></tr><tr><td>#2</td><td>reportType = [<br>reportDTCByReadinessGroupIdentifier ]</td><td>M</td><td>56₁₆</td><td>LEV_<br>RDTCBRGI</td></tr><tr><td>#3</td><td>FunctionalGroupIdentifier</td><td>M</td><td>00₁₆ 至 FE₁₆</td><td>FGID</td></tr><tr><td>#4</td><td>DTCStatusAvailabilityMask</td><td>M</td><td>00₁₆ 至 FF₁₆</td><td>DTCSAM</td></tr><tr><td>#5</td><td>DTCFormatIdentifier</td><td>M</td><td>00₁₆ 至 FF₁₆</td><td>DTCFID_</td></tr><tr><td>#6</td><td>DTCReadinessGroupIdentifier</td><td>M</td><td>00₁₆ 至 FE₁₆</td><td>RGI</td></tr><tr><td>#7<br>#8<br>#9<br>#10<br>:<br>#n<br>#n-2<br>#n-1<br>#n</td><td>DTCAndStatusRecord[] = [<br>DTCHighByte#1<br>DTCMiddleByte#1<br>DTCLowByte#1<br>statusOfDTC#1<br>:<br>DTCHighByte#m<br>DTCMiddleByte#m<br>DTCLowByte#m<br>statusOfDTC#m ]</td><td>C1<br>C1<br>C1<br>C1<br>:<br>C2<br>C2<br>C2<br>C2</td><td>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>:<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆<br>00₁₆ 至 FF₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC<br>:<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td colspan=5>C1：若至少有一个 DTC 与客户端定义的就绪组标识符（Readiness Group Identifier）相匹配，则应存在该参数。<br>C2：仅当有多于一个 DTC 与客户端定义的就绪组标识符相匹配时，才存在该参数记录。</td></tr></table>

@@ 15#0 da39a3ee
=

@@ 15.2#0 da39a3ee
=

@@ 15.2.2#0 da39a3ee
=

@@ 15.2.3#0 da39a3ee
=

@@ 15.3#0 da39a3ee
=

@@ 15.3.2#0 da39a3ee
=

@@ 15.3.3#0 da39a3ee
=

@@ 15.4#0 da39a3ee
=

@@ 15.4.2#0 da39a3ee
=

@@ 15.4.3#0 da39a3ee
=

@@ 15.5#0 da39a3ee
=

@@ 15.5.2#0 da39a3ee
=

@@ 15.5.3#0 da39a3ee
=

@@ 15.5.5#0 da39a3ee
=

@@ 15.5.5.1#0 da39a3ee
=

@@ 15.6#0 da39a3ee
=

@@ 15.6.2#0 da39a3ee
=

@@ 15.6.3#0 da39a3ee
=

@@ 15.6.5#0 da39a3ee
=

@@ 15.6.5.1#1 0281c228
本子条款规定了适用于本消息流示例的条件。

@@ 15.6.5.1#2 61219bd5
注：本示例仅限于描述 requestFileTransfer 请求和 requestFileTransfer 肯定响应。在此场景下，transferData 和 requestTransferExit 的用法与这些服务配合 requestDownload 或 requestUpload 使用时相同，因此描述下载/上传序列的示例同样适用。

@@ 15.6.5.1#3 6e18bacc
表 485 规定了消息参数值。

@@ 15.6.5.1#5 3baf3ac0
<table><tr><td>数据参数名</td><td>数据参数值</td><td>数据参数描述</td></tr><tr><td>modeOfOperation</td><td>01₁₆</td><td>AddFile</td></tr><tr><td>filePathAndNameLength</td><td>001E₁₆</td><td>参数 filePathAndName 的长度为 30。</td></tr><tr><td>filePathAndName</td><td>&quot;D:\mapdata\europe\germany1.yxz&quot;</td><td>包含文件名的路径。</td></tr><tr><td>dataFormatIdentifier</td><td>11₁₆</td><td>compressionMethod = 1X₁₆；<br>encryptingMethod = X1₁₆</td></tr><tr><td>fileSizeParameterLength</td><td>02₁₆</td><td>两个文件大小参数的长度均为 2 字节。</td></tr><tr><td>fileSizeUncompressed</td><td>C350₁₆</td><td>50 kbyte</td></tr><tr><td>fileSizeCompressed</td><td>7530₁₆</td><td>30 kbyte</td></tr></table>

@@ 15.6.5.2#1 f8659aac
表 486 和表 487 给出了 RequestFileTransfer 请求和响应消息流的示例。

@@ 15.6.5.2#2 19ef448d
<table><tr><td colspan=2>消息方向</td><td colspan=3>服务器 → 客户端</td></tr><tr><td colspan=2>消息类型</td><td colspan=3>响应</td></tr><tr><td>A_Data 字节</td><td colspan=2>描述（所有值均为十六进制）</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td colspan=2>RequestFileTransfer 请求 SID</td><td>38₁₆</td><td>RFT</td></tr><tr><td>#2</td><td colspan=2>modeOfOperation</td><td>01₁₆</td><td>MOOP</td></tr><tr><td>#3<br>#4</td><td colspan=2>filePathAndNameLength [<br>byte#1 (MSB)<br>byte#2] (LSB)</td><td>00₁₆<br>1E₁₆</td><td>FPL_B1<br>FPL_B2</td></tr><tr><td>#5<br>#6<br>#7<br>#8<br>#9<br>#10<br>#11<br>#12<br>#13<br>#14<br>#15<br>#16<br>#17<br>#18<br>#19<br>#20<br>#21<br>#22<br>#23<br>#24<br>#25<br>#26<br>#27<br>#28<br>#29<br>#30<br>#31<br>#32<br>#33<br>#34</td><td colspan=2>filePathAndName = [<br>byte#1 (MSB)<br>byte#2<br>byte#3<br>byte#4<br>byte#5<br>byte#6<br>byte#7<br>byte#8<br>byte#9<br>byte#10<br>byte#11<br>byte#12<br>byte#13<br>byte#14<br>byte#15<br>byte#16<br>byte#17<br>byte#18<br>byte#19<br>byte#20<br>byte#21<br>byte#22<br>byte#23<br>byte#24<br>byte#25<br>byte#26<br>byte#27<br>byte#28<br>byte#29<br>byte#30]</td><td>44₁₆<br>3A₁₆<br>5C₁₆<br>6D₁₆<br>61₁₆<br>70₁₆<br>64₁₆<br>61₁₆<br>74₁₆<br>61₁₆<br>5C₁₆<br>65₁₆<br>75₁₆<br>72₁₆<br>6F₁₆<br>70₁₆<br>65₁₆<br>5C₁₆<br>67₁₆<br>65₁₆<br>72₁₆<br>6D₁₆<br>61₁₆<br>6E₁₆<br>79₁₆<br>31₁₆<br>2E₁₆<br>79₁₆<br>78₁₆<br>7A₁₆</td><td>FP_B1<br>FP_B2<br>FP_B3<br>FP_B4<br>FP_B5<br>FP_B6<br>FP_B7<br>FP_B8<br>FP_B9<br>FP_B10<br>FP_B11<br>FP_B12<br>FP_B13<br>FP_B14<br>FP_B15<br>FP_B16<br>FP_B17<br>FP_B18<br>FP_B19<br>FP_B20<br>FP_B21<br>FP_B22<br>FP_B23<br>FP_B24<br>FP_B25<br>FP_B26<br>FP_B27<br>FP_B28<br>FP_B29<br>FP_B30</td></tr><tr><td>#35</td><td colspan=2>dataFormatIdentifier</td><td>11₁₆</td><td>DFI_</td></tr><tr><td>#36</td><td colspan=2>fileSizeParameterLength</td><td>02₁₆</td><td>FSL</td></tr><tr><td>#37<br>#38</td><td colspan=2>fileSizeUnCompressed= [<br>byte#1 (MSB)<br>byte#2 ]</td><td>C3₁₆<br>50₁₆</td><td>FSUC_B1<br>FSUC_Bk</td></tr><tr><td>#39<br>#40</td><td colspan=2>fileSizeCompressed= [<br>byte#1 (MSB)<br>byte#2 ]</td><td>75₁₆<br>30₁₆</td><td>FSC_B1<br>FSC_Bk</td></tr></table>

@@ 15.6.5.2#4 a136d7b3
<table><tr><td colspan=2>消息方向</td><td colspan=3>服务器 → 客户端</td></tr><tr><td colspan=2>消息类型</td><td colspan=3>响应</td></tr><tr><td>A_Data 字节</td><td colspan=2>描述（所有值均为十六进制）</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td colspan=2>RequestFileTransfer 响应 SID</td><td>78₁₆</td><td>RRFT</td></tr><tr><td>#2</td><td colspan=2>modeOfOperation</td><td>01₁₆</td><td>MOOP</td></tr><tr><td>#3</td><td colspan=2>lengthFormatIdentifier</td><td>02₁₆</td><td>LFID</td></tr><tr><td>#4<br>#5</td><td colspan=2>maxNumberOfBlockLength = [<br>byte#1 (MSB)<br>byte#m ]</td><td>C3₁₆<br>50₁₆</td><td>MNROB_<br>B1<br>B2</td></tr><tr><td>#6</td><td colspan=2>dataFormatIdentifier</td><td>11₁₆</td><td>DFI_</td></tr></table>

@@ 17.4#0 da39a3ee
=

@@ 17.4.1#1 eca8a5e7
下面的示例给出了单个服务器进行非易失性服务器存储器编程时的 CAN 消息通信。所给出的消息流基于单个服务器以及两个模块的传输，每个模块的长度为 511 字节。被重新编程的服务器的网络层缓冲区大小为 255 字节（在 RequestDownload 肯定响应消息中报告）。本编程示例使用 ISO 15765-4 中规定的 11 位 OBD CAN 标识符。因此，所有帧均应以填充字节补齐（DLC = 8）。请求消息的所有 CAN 帧均以填充字节 55₁₆ 补齐。响应消息的所有 CAN 帧均以填充字节 AA₁₆ 补齐。

@@ 17.4.1#2 1db6f661
注：填充字节可以为任意值。

@@ 17.4.2#1 11ad0f32
见表 505 至表 507。

@@ 17.4.2#3 b36edbcc
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>27,2174</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 10 03 55 55 55 55 55</td><td>DSC 消息-SF</td></tr><tr><td>0,0001</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>06 50 03 00 96 17 70 AA</td><td>DSC 消息-SF</td></tr><tr><td>0,0002</td><td>1</td><td>7E9</td><td>响应</td><td>8</td><td>06 50 03 00 96 17 70 AA</td><td>DSC 消息-SF</td></tr></table>

@@ 17.4.2#4 c6b03d6b
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>0,0505</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 85 02 55 55 55 55 55</td><td>CDTCS 消息-SF</td></tr><tr><td>0,0001</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>02 C5 02 AA AA AA AA AA</td><td>CDTCS 消息-SF</td></tr><tr><td>0,0001</td><td>1</td><td>7E9</td><td>响应</td><td>8</td><td>02 C5 02 AA AA AA AA AA</td><td>CDTCS 消息-SF</td></tr></table>

@@ 17.4.2#5 ea20fba5
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>1,0007</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>03 28 03 01 55 55 55 55</td><td>CC 消息-SF</td></tr><tr><td>0,0001</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>02 68 03 AA AA AA AA AA</td><td>CC 消息-SF</td></tr><tr><td>0,0001</td><td>1</td><td>7E9</td><td>响应</td><td>8</td><td>02 68 03 AA AA AA AA AA</td><td>CC 消息-SF</td></tr><tr><td colspan=7>注：以 SubFunction disableRxAndTx in the application 成功执行 CommunicationControl 之后，大约每 2 s 发送一条功能寻址的 TesterPresent 消息，其 suppressPosRspMsgIndicationBit（SubFunction 的位 7）= TRUE (1)（无响应），以使所有服务器保持在该状态，从而不发送正常通信消息。</td></tr></table>

@@ 17.4.3#1 d7001e4d
见表 508 至表 523。

@@ 17.4.3#2 999aeada
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>1,6964</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>02 10 02 55 55 55 55 55</td><td>DSC 消息-SF</td></tr><tr><td>0,0012</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>06 50 02 00 FA 0B B8 AA</td><td>DSC 消息-SF</td></tr><tr><td>1,9987</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr></table>

@@ 17.4.3#4 35fff004
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>1,0000</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>02 27 01 55 55 55 55 55</td><td>SA 消息-SF</td></tr><tr><td>0,0008</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>04 67 01 21 74 AA AA AA</td><td>SA 消息-SF</td></tr><tr><td>0,9989</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr></table>

@@ 17.4.3#5 840f86ab
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>1,9998</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>04 27 02 47 11 55 55 55</td><td>SA 消息-SF</td></tr><tr><td>0,0002</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr><tr><td>0,0008</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>02 67 02 AA AA AA AA AA</td><td>SA 消息-SF</td></tr><tr><td>1,9992</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr></table>

@@ 17.4.3#6 bae0af7e
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>0,9995</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>04 31 01 FF 00 55 55 55</td><td>RC 消息-SF</td></tr><tr><td>0,0001</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>03 7F 31 78 AA AA AA AA</td><td>带 NRC78 的 NR-SF</td></tr><tr><td>1,0004</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr><tr><td>1,9995</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>03 7F 31 78 AA AA AA AA</td><td>带 NRC78 的 NR-SF</td></tr><tr><td>0,0005</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr><tr><td>2,0001</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr><tr><td>1,0002</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>04 71 01 FF 00 AA AA AA</td><td>RC 消息-SF</td></tr><tr><td>0,9998</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr></table>

@@ 17.4.3#7 2035c497
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>1,9989</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>10 09 34 00 33 00 19 68</td><td>RD 消息-FF</td></tr><tr><td>0,0001</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>30 00 00 AA AA AA AA AA</td><td>FlowControl</td></tr><tr><td>0,0010</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr><tr><td>0,0001</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>21 00 01 FF 55 55 55 55</td><td>RD 消息-CF</td></tr><tr><td>0,0012</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>04 74 20 00 FF AA AA AA</td><td>RD 消息-SF</td></tr><tr><td>1,9987</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr></table>

@@ 17.4.3#9 2dff669e
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>0,9996</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>10 FF 36 01 02 03 04 05</td><td>TD 消息-FF)</td></tr><tr><td>0,0001</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>30 00 00 AA AA AA AA AA</td><td>FlowControl</td></tr><tr><td>0,0012</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>21 06 07 08 09 0A 0B 0C</td><td>TD 消息-CF</td></tr><tr><td>0,0010</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>22 0D 0E 0F 10 11 12 13</td><td>TD 消息-CF</td></tr><tr><td>0,0010</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>23 14 15 16 17 18 19 1A</td><td>TD 消息-CF</td></tr><tr><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td></tr><tr><td>0,0010</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>23 F4 F5 F6 F7 F8 F9 FA</td><td>TD 消息-CF</td></tr><tr><td>0,0009</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>24 FB FC FD FE 55 55 55</td><td>TD 消息-CF</td></tr><tr><td>0,0011</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>02 76 01 AA AA AA AA AA</td><td>TD 消息-SF</td></tr><tr><td>0,9630</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr></table>

@@ 17.4.3#10 c940d7b7
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>1,9994</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>10 FF 36 02 02 03 04 05</td><td>TD 消息（FF）</td></tr><tr><td>0,0001</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>30 00 00 AA AA AA AA AA</td><td>FlowControl</td></tr><tr><td>0,0012</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>21 06 07 08 09 0A 0B 0C</td><td>TD 消息（CF）</td></tr><tr><td>0,0010</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>22 0D 0E 0F 10 11 12 13</td><td>TD 消息（CF）</td></tr><tr><td>0,0010</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>23 14 15 16 17 18 19 1A</td><td>TD 消息（CF）</td></tr><tr><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td></tr><tr><td>0,0010</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>23 F4 F5 F6 F7 F8 F9 FA</td><td>TD 消息（CF）</td></tr><tr><td>0,0009</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>24 FB FC FD FE 55 55 55</td><td>TD 消息（CF）</td></tr><tr><td>0,0011</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>02 76 02 AA AA AA AA AA</td><td>TD 消息</td></tr><tr><td>1,9633</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息</td></tr></table>

@@ 17.4.3#11 b86028c3
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>0,9991</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>07 36 03 02 03 04 05 06</td><td>TD 消息-SF</td></tr><tr><td>0,0011</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>02 76 03 AA AA AA AA AA</td><td>TD 消息-SF</td></tr><tr><td>0,9998</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr></table>

@@ 17.4.3#13 ba05ed59
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>1,9999</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>01 37 55 55 55 55 55 55</td><td>RTE 消息-SF</td></tr><tr><td>0,0002</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr><tr><td>0,0009</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>01 77 AA AA AA AA AA AA</td><td>RTE 消息-SF</td></tr><tr><td>1,9992</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr><tr><td>2,0001</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr></table>

@@ 17.4.3#14 1550fc45
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>1,9995</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>10 09 34 00 33 00 1B 67</td><td>RD 消息-FF</td></tr><tr><td>0,0001</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>30 00 00 AA AA AA AA AA</td><td>FlowControl</td></tr><tr><td>0,0004</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr><tr><td>0,0007</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>21 00 01 FF 55 55 55 55</td><td>RD 消息-CF</td></tr><tr><td>0,0012</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>04 74 20 00 FF AA AA AA</td><td>RD 消息-SF</td></tr><tr><td>1,9982</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr></table>

@@ 17.4.3#15 438daf50
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>1,0002</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>10 FF 36 01 02 03 04 05</td><td>TD 消息-FF</td></tr><tr><td>0,0001</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>30 00 00 AA AA AA AA AA</td><td>FlowControl</td></tr><tr><td>0,0012</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>21 06 07 08 09 0A 0B 0C</td><td>TD 消息-CF</td></tr><tr><td>0,0010</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>22 0D 0E 0F 10 11 12 13</td><td>TD 消息-CF</td></tr><tr><td>0,0010</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>23 14 15 16 17 18 19 1A</td><td>TD 消息-CF</td></tr><tr><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td></tr><tr><td>0,0010</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>23 F4 F5 F6 F7 F8 F9 FA</td><td>TD 消息-CF</td></tr><tr><td>0,0009</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>24 FB FC FD FE 55 55 55</td><td>TD 消息-CF</td></tr><tr><td>0,0011</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>02 76 01 AA AA AA AA AA</td><td>TD 消息-SF</td></tr><tr><td>1,9626</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr></table>

@@ 17.4.3#17 58349baa
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>1,9994</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>10 FF 36 02 02 03 04 05</td><td>TD 消息-FF</td></tr><tr><td>0,0001</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>30 00 00 AA AA AA AA AA</td><td>FlowControl</td></tr><tr><td>0,0012</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>21 06 07 08 09 0A 0B 0C</td><td>TD 消息-CF</td></tr><tr><td>0,0010</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>22 0D 0E 0F 10 11 12 13</td><td>TD 消息-CF</td></tr><tr><td>0,0010</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>23 14 15 16 17 18 19 1A</td><td>TD 消息-CF</td></tr><tr><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td><td>:</td></tr><tr><td>0,0010</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>23 F4 F5 F6 F7 F8 F9 FA</td><td>TD 消息-CF</td></tr><tr><td>0,0009</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>24 FB FC FD FE 55 55 55</td><td>TD 消息-CF</td></tr><tr><td>0,0011</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>02 76 02 AA AA AA AA AA</td><td>TD 消息-SF</td></tr><tr><td>1,9633</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr></table>

@@ 17.4.3#18 e5d6628b
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>0,9996</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>07 36 03 02 03 04 05 06</td><td>TD 消息-FF</td></tr><tr><td>0,0011</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>02 76 03 AA AA AA AA AA</td><td>TD 消息-SF</td></tr><tr><td>0,9993</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr><tr><td>2,0001</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr></table>

@@ 17.4.3#19 680b877d
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>0,0002</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>01 37 55 55 55 55 55 55</td><td>RTE 消息-SF</td></tr><tr><td>0,0011</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>01 77 AA AA AA AA AA AA</td><td>RTE 消息-SF</td></tr><tr><td>1,9987</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr><tr><td>2,0001</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr></table>

@@ 17.4.3#21 79f4ea1d
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>1,0012</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>04 31 01 FF 01 55 55 55</td><td>RC 消息-SF</td></tr><tr><td>0,0001</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>03 7F 31 78 AA AA AA AA</td><td>带 NRC78 的 NR-SF</td></tr><tr><td>0,9987</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr><tr><td>2,0001</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr><tr><td>0,0011</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>03 7F 31 78 AA AA AA AA</td><td>带 NRC78 的 NR-SF</td></tr><tr><td>1,9990</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr><tr><td>1,0019</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>04 71 01 FF 01 AA AA AA</td><td>RC 消息-SF</td></tr><tr><td>0,9982</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr><tr><td>2,0001</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr></table>

@@ 17.4.3#22 892c15cf
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>0,0004</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>10 14 2E F1 90 57 41 4C</td><td>WDBI 消息-FF</td></tr><tr><td>0,0001</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>30 00 00 AA AA AA AA AA</td><td>FlowControl</td></tr><tr><td>0,0012</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>21 54 4F 4E 53 2D 57 45</td><td>WDBI 消息-CF</td></tr><tr><td>0,0010</td><td>1</td><td>7E0</td><td>物理寻址请求</td><td>8</td><td>22 42 2E 43 4F 4D 20 20</td><td>WDBI 消息-CF</td></tr><tr><td>0,0011</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>03 6E F1 90 AA AA AA AA</td><td>WDBI 消息-SF</td></tr><tr><td>1,9961</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr><tr><td>2,0001</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 3E 80 55 55 55 55 55</td><td>TP 消息-SF</td></tr></table>

@@ 17.4.4#1 fd406329
编程后步骤见表 524。

@@ 17.4.4#2 22b47f78
<table><tr><td>相对时间</td><td>Ch.#</td><td>CAN ID</td><td>客户端请求/服务器响应</td><td>DLC</td><td>PCI 及帧数据字节</td><td>说明</td></tr><tr><td>0,3946</td><td>1</td><td>7DF</td><td>功能寻址请求</td><td>8</td><td>02 11 01 55 55 55 55 55</td><td>ER 消息-SF</td></tr><tr><td>0,0011</td><td>1</td><td>7E8</td><td>响应</td><td>8</td><td>02 51 01 AA AA AA AA AA</td><td>ER 消息-SF</td></tr><tr><td>0,0001</td><td>1</td><td>7E9</td><td>响应</td><td>8</td><td>02 51 01 AA AA AA AA AA</td><td>ER 消息-SF</td></tr></table>

@@ 10.9.5.3#1 bbc28e71
表 157 规定了 ResponseOnEvent 请求消息流示例 #2。

@@ 10.9.5.3#3 3132543a
<table><tr><td colspan=2>消息方向</td><td colspan=3>客户端 → 服务器</td></tr><tr><td colspan=2>消息类型</td><td colspan=3>请求</td></tr><tr><td>A_Data 字节</td><td colspan=2>描述（所有值均为十六进制）</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td colspan=2>ResponseOnEvent 请求 SID</td><td>86₁₆</td><td>ROE</td></tr><tr><td>#2</td><td colspan=2>eventTypeRecord [ eventType ] = onDTCStatusChange，<br>storageState = doNotStoreEvent，<br>suppressPosRspMsgIndicationBit = FALSE</td><td>01₁₆</td><td>ET_ODTCSC</td></tr><tr><td>#3</td><td colspan=2>eventWindowTime = 无限</td><td>02₁₆</td><td>EWT</td></tr><tr><td>#4</td><td colspan=2>eventTypeRecord [ eventTypeParameter ] = testFailed 状态</td><td>01₁₆</td><td>ETP1</td></tr><tr><td>#5</td><td colspan=2>serviceToRespondToRecord [ serviceId ] = ReadDTCInformation</td><td>19₁₆</td><td>RDTCI</td></tr><tr><td>#6</td><td colspan=2>serviceToRespondToRecord [ SubFunction ] = reportNumberOfDTCByStatusMask</td><td>01₁₆</td><td>RNDTC</td></tr><tr><td>#7</td><td colspan=2>serviceToRespondToRecord [ DTCStatusMask ] = testFailed 状态</td><td>01₁₆</td><td>DTCSM</td></tr></table>

@@ 10.9.5.3#4 30567440
表 158 规定了 ResponseOnEvent 初始肯定响应消息流示例 #2。

@@ 10.9.5.3#5 60f541cb
<table><tr><td colspan=2>消息方向</td><td colspan=3>服务器 → 客户端</td></tr><tr><td colspan=2>消息类型</td><td colspan=3>响应</td></tr><tr><td>A_Data 字节</td><td colspan=2>描述（所有值均为十六进制）</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td colspan=2>ResponseOnEvent 响应 SID</td><td>C6₁₆</td><td>ROEPR</td></tr><tr><td>#2</td><td colspan=2>eventType = onDTCStatusChange</td><td>01₁₆</td><td>ET_ODTCSC</td></tr><tr><td>#3</td><td colspan=2>numberOfIdentifiedEvents = 0</td><td>00₁₆</td><td>NOIE</td></tr><tr><td>#4</td><td colspan=2>eventWindowTime = 无限</td><td>02₁₆</td><td>EWT</td></tr><tr><td>#5</td><td colspan=2>eventTypeRecord [ eventTypeParameter ] = testFailed 状态</td><td>01₁₆</td><td>ETP1</td></tr><tr><td>#6<br>#7<br>#8</td><td colspan=2>serviceToRespondToRecord [ serviceId ] = ReadDTCInformation<br>serviceToRespondToRecord [ SubFunction ] = reportNumberOfDTCByStatusMask<br>serviceToRespondToRecord [ DTCStatusMask ] = testFailed 状态</td><td>19₁₆<br>01₁₆<br>01₁₆</td><td>RDTCI<br>RNDTC<br>DTCSM</td></tr></table>

@@ 10.9.5.3#6 43d289ce
事件逻辑已建立，现在应将其激活。

@@ 10.9.5.3#7 9a70e6fb
表 159 规定了 ResponseOnEvent 请求消息流示例 #2 的启动。

@@ 10.9.5.3#9 bab7aea0
<table><tr><td colspan=2>消息方向</td><td colspan=3>客户端 → 服务器</td></tr><tr><td colspan=2>消息类型</td><td colspan=3>请求</td></tr><tr><td>A_Data 字节</td><td colspan=2>描述（所有值均为十六进制）</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td colspan=2>ResponseOnEvent 请求 SID</td><td>86₁₆</td><td>ROE</td></tr><tr><td>#2</td><td colspan=2>eventTypeRecord [ eventType ] = startResponseOnEvent，<br>storageState = doNotStoreEvent，<br>suppressPosRspMsgIndicationBit = FALSE</td><td>05₁₆</td><td>ET_STRTROE</td></tr><tr><td>#3</td><td colspan=2>eventWindowTime（不予评估）</td><td>02₁₆</td><td>EWT</td></tr></table>

@@ 10.9.5.3#10 42c46484
表 160 规定了 ResponseOnEvent 肯定响应消息流示例 #2。

@@ 10.9.5.3#11 6f0c5ac8
<table><tr><td colspan=2>消息方向</td><td colspan=3>服务器 → 客户端</td></tr><tr><td colspan=2>消息类型</td><td colspan=3>响应</td></tr><tr><td>A_Data 字节</td><td colspan=2>描述（所有值均为十六进制）</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td colspan=2>ResponseOnEvent 响应 SID</td><td>C6₁₆</td><td>ROEPR</td></tr><tr><td>#2</td><td colspan=2>eventType = onDTCStatusChange</td><td>05₁₆</td><td>ET_ODTCSC</td></tr><tr><td>#3</td><td colspan=2>numberOfIdentifiedEvents = 0</td><td>00₁₆</td><td>NOIE</td></tr><tr><td>#4</td><td colspan=2>eventWindowTime</td><td>02₁₆</td><td>EWT</td></tr></table>

@@ 10.9.5.3#12 1edf48ca
如果指定的事件发生，服务器按照所指定的 serviceToRespondToRecord 发送响应消息。  
表 161 规定了 ReadDTCInformation 肯定响应消息流示例 #2。

@@ 10.9.5.3#13 16624b0a
<table><tr><td colspan=2>消息方向</td><td colspan=3>服务器 → 客户端</td></tr><tr><td colspan=2>消息类型</td><td colspan=3>响应</td></tr><tr><td>A_Data 字节</td><td colspan=2>描述（所有值均为十六进制）</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td colspan=2>ReadDTCInformation 响应 SID</td><td>59₁₆</td><td>RDTCI</td></tr><tr><td>#2</td><td colspan=2>DTCStatusAvailibilityMask</td><td>XX₁₆</td><td>DTCSAM</td></tr><tr><td>#3<br>#4</td><td colspan=2>DTCCount [ DTCCountHighByte ] = 0<br>DTCCount [ DTCCountLowByte ] = 4</td><td>00₁₆<br>04₁₆</td><td>DTCCNT_HB<br>DTCCNT_LB</td></tr></table>

@@ 10.9.5.3#14 6eeb18a1
以下流程图展示了两种不同的服务器行为：  
— 无限事件窗口内未发生事件。

@@ 10.9.5.3#15 42e96a6e
— 无限事件窗口内发生多个事件（#1 至 #n）。serviceToRespondTo 的每个肯定响应都与一个已识别的事件（#1 至 #n）相关，且应具有相同的服务标识符（SI），但内容可以不同。

@@ 10.9.5.3#16 ab1d3736
图 18 描绘了无限事件窗口——活动事件窗口期间无事件。

@@ 10.9.5.4#1 fb93cb85
本示例仅说明 SubFunction 参数“onComparisonOfValues”的用法，并假定示例 #1 和示例 #2 中所述 ROE 服务的通信行为保持不变。因此，本示例不描述完整的消息流，而只给出并解释事件窗口设置请求消息以及针对所发生事件的肯定响应消息。启动和停止请求消息以及各种响应消息已在上述示例中描述。适用以下条件：

@@ 10.9.5.4#2 6030bdd4
— 选择服务 22₁₆——ReadDataByIdentifier 作为 serviceToRespondTo，

@@ 10.9.5.4#3 08f585a9
— dataIdentifier 0104₁₆ 包含待比较的测量值，位于数据字节 #11 和 #12（该测量值也可以通过服务 22₁₆ 读取），

@@ 10.9.5.4#4 46b3946b
— 如果测量值（MV）高于所谓的比较参数（CP），则发生事件，因此运算符值（见下文描述）选为 01₁₆——“MV > CP”，

@@ 10.9.5.4#5 71e3eb42
— 迟滞值选为 0A₁₆——10 %，

@@ 10.9.5.4#6 e7424737
— eventWindowTime 选为值 02₁₆——“无限”，

@@ 10.9.5.4#7 33033a10
— doNotStoreEvent（eventType SubFunction 的位 6）选为值 0₂，

@@ 10.9.5.4#8 da55e7b6
— 在任何情况下都请求响应。

@@ 10.9.5.4#9 5d6b41e6
示例的定义：

@@ 10.9.5.4#10 9cd8710b
— Byte#4 至 5：dataIdentifier 0104₁₆

@@ 10.9.5.4#11 a9cb9a03
— Byte#6 至 7：读数的位置以及读数类型的定义。

@@ 10.9.5.4#12 5e18e2ee
示例 1：如果读数位于数据记录的第 11 个字节，则适用以下内容：

@@ 10.9.5.4#13 9c5ed786
— 11x8 = 88（十进制）= 000101 1000₂ Bit#10 - Bit#14：以位计的长度 - 1。

@@ 10.9.5.4#14 0778d4a8
— 5 位最多可表示 32 位的大小，即“long”。

@@ 10.9.5.4#15 65d29260
示例 2：因此，对于“word”，长度为 15（十进制）= 0 1111₂。Bit#15：符号项：1 = 有符号，0 = 无符号。

@@ 10.9.5.4#16 f9fa935b
示例 3：完整的赋值为：

@@ 10.9.5.4#17 62d89828
— 1011 1100 0101 1000₂ = BC58₁₆，因此 byte#6 包含 BC₁₆，byte#7 包含 58₁₆

@@ 10.9.5.4#18 37d7e30f
— Byte#8：比较运算（运算符）

@@ 10.9.5.4#19 d1872123
示例 4：运算符 MV > CP = 01₁₆

@@ 10.9.5.4#20 ec6265d7
— Byte#9-12：比较参数。由于其长度为 4 字节，从“Bit”到“Long”类型的所有数据格式均可传输。

@@ 10.9.5.4#21 28047315
示例 5：如果比较值为 5 242 = 0000 147A₁₆

@@ 10.9.5.4#22 1e9fa12d
— byte#9 = 00₁₆，byte#10 = 00₁₆，byte#11 = 14₁₆，byte#12 = 7A₁₆

@@ 10.9.5.4#23 d2f47bf8
— Byte#13：迟滞值（以比较参数的百分比规定）。该值直接给定，仅适用于运算符“<”和“>”。如果比较值为零，则迟滞值应定义为绝对值。

@@ 10.9.5.4#24 7baf3749
示例 6：迟滞值 10 % = 0A₁₆。

@@ 10.9.5.4#26 071346ff
表 162 规定了 ResponseOnEvent 请求消息示例 #3。

@@ 10.9.5.4#27 15e5bf2f
<table><tr><td colspan=2>消息方向</td><td colspan=3>客户端 → 服务器</td></tr><tr><td colspan=2>消息类型</td><td colspan=3>请求</td></tr><tr><td>A_Data 字节</td><td colspan=2>描述（所有值均为十六进制）</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td colspan=2>ResponseOnEvent 请求 SID</td><td>86₁₆</td><td>ROE</td></tr><tr><td>#2</td><td colspan=2>eventTypeRecord [ eventType ] = onComparisonOfValues，<br>storageState = doNotStoreEvent<br>suppressPosRspMsgIndicationBit = FALSE</td><td>07₁₆</td><td>ET_OCOV</td></tr><tr><td>#3</td><td colspan=2>eventWindowTime = 无限</td><td>02₁₆</td><td>EWT</td></tr><tr><td>#4</td><td colspan=2>eventTypeRecord [ eventTypeParameter#1 ] = recordDataIdentifier（高字节）</td><td>01₁₆</td><td>ETR_ETP1</td></tr><tr><td>#5</td><td colspan=2>eventTypeRecord [ eventTypeParameter#2 ] = recordDataIdentifier（低字节）</td><td>04₁₆</td><td>ETR_ETP2</td></tr><tr><td>#6</td><td colspan=2>eventTypeRecord [ eventTypeParameter#3 ] = Valueinfo#1</td><td>BC₁₆</td><td>ETR_ETP3</td></tr><tr><td>#7</td><td colspan=2>eventTypeRecord [ eventTypeParameter#4 ] = Valueinfo#2</td><td>58₁₆</td><td>ETR_ETP4</td></tr><tr><td>#8</td><td colspan=2>eventTypeRecord [ eventTypeParameter#5 ] = 运算符</td><td>01₁₆</td><td>ETR_ETP5</td></tr><tr><td>#9</td><td colspan=2>eventTypeRecord [ eventTypeParameter#6 ] = 比较参数（Byte#4）</td><td>00₁₆</td><td>ETR_ETP6</td></tr><tr><td>#10</td><td colspan=2>eventTypeRecord [ eventTypeParameter#7 ] = 比较参数（Byte#3）</td><td>00₁₆</td><td>ETR_ETP7</td></tr><tr><td>#11</td><td colspan=2>eventTypeRecord [ eventTypeParameter#8 ] = 比较参数（Byte#2）</td><td>14₁₆</td><td>ETR_ETP8</td></tr><tr><td>#12</td><td colspan=2>eventTypeRecord [ eventTypeParameter#9 ] = 比较参数（Byte#1）</td><td>7A₁₆</td><td>ETR_ETP9</td></tr><tr><td>#13</td><td colspan=2>eventTypeRecord [ eventTypeParameter#10 ] = 迟滞 [%]</td><td>0A₁₆</td><td>ETR_ETP10</td></tr><tr><td>#14</td><td colspan=2>serviceToRespondToRecord [ serviceID ] = ReadDataByIdentifier</td><td>22₁₆</td><td>RDBI</td></tr><tr><td>#15</td><td colspan=2>serviceToRespondToRecord [ serviceParameter#1 ] = dataIdentifier (MSB)</td><td>01₁₆</td><td>DID_B1</td></tr><tr><td>#16</td><td colspan=2>serviceToRespondToRecord [ serviceParameter#2 ] = dataIdentifier (LSB)</td><td>04₁₆</td><td>DID_B2</td></tr></table>

@@ 10.9.5.4#28 f69a8437
注：未给出响应消息及后续的初始化序列。

@@ 10.9.5.4#29 57126d9d
在事件窗口成功建立且 ROE 机制激活之后，如果测量值高于 5 242（十进制），服务器即作出反应。所指定的事件发生，服务器发送以下消息。

@@ 10.9.5.4#30 a57258b5
表 163 规定了 ReadDataByIdentifier 肯定响应消息示例 #3。

@@ 10.9.5.4#32 762ccc75
<table><tr><td colspan=2>消息方向</td><td colspan=3>服务器 → 客户端</td></tr><tr><td colspan=2>消息类型</td><td colspan=3>响应</td></tr><tr><td>A_Data 字节</td><td colspan=2>描述（所有值均为十六进制）</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td colspan=2>ReadDataByIdentifier 响应 SID</td><td>62₁₆</td><td>RDBIPR</td></tr><tr><td>#2</td><td colspan=2>dataIdentifier [ byte#1 ] (MSB)</td><td>01₁₆</td><td>DID_B1</td></tr><tr><td>#3</td><td colspan=2>dataIdentifier [ byte#2 ] (LSB)</td><td>04₁₆</td><td>DID_B2</td></tr><tr><td>#4</td><td colspan=2>dataRecord [ data#1 ]</td><td>XX₁₆</td><td>DREC_DATA1</td></tr><tr><td>#5</td><td colspan=2>dataRecord [ data#2 ]</td><td>XX₁₆</td><td>DREC_DATA2</td></tr><tr><td>#6</td><td colspan=2>dataRecord [ data#3 ]</td><td>XX₁₆</td><td>DREC_DATA3</td></tr><tr><td>#7</td><td colspan=2>dataRecord [ data#4 ]</td><td>XX₁₆</td><td>DREC_DATA4</td></tr><tr><td>#8</td><td colspan=2>dataRecord [ data#5 ]</td><td>XX₁₆</td><td>DREC_DATA5</td></tr><tr><td>#9</td><td colspan=2>dataRecord [ data#6 ]</td><td>XX₁₆</td><td>DREC_DATA6</td></tr><tr><td>#10</td><td colspan=2>dataRecord [ data#7 ]</td><td>XX₁₆</td><td>DREC_DATA7</td></tr><tr><td>#11</td><td colspan=2>dataRecord [ data#8 ]</td><td>XX₁₆</td><td>DREC_DATA8</td></tr><tr><td>#12</td><td colspan=2>dataRecord [ data#9 ]</td><td>XX₁₆</td><td>DREC_DATA9</td></tr><tr><td>#13</td><td colspan=2>dataRecord [ data#10 ]</td><td>XX₁₆</td><td>DREC_DATA10</td></tr><tr><td>#14</td><td colspan=2>dataRecord [ data#11 ]<br>byte#11 的数据内容：14₁₆</td><td>14₁₆</td><td>DREC_DATA11</td></tr><tr><td>#15</td><td colspan=2>dataRecord [ data#12 ]<br>byte#12 的数据内容：7B₁₆</td><td>7B₁₆</td><td>DREC_DATA12</td></tr><tr><td>:</td><td colspan=2>:</td><td>:</td><td>:</td></tr></table>

@@ 10.9.5.4#33 cdf83b26
只有当测量值至少一次低于比较参数值的 90 % 之后，才会再次发生事件。这一行为由迟滞值规定。如果满足该条件且测量值再次高于比较值，则发生新的事件，服务器发送新的 ReadDataByIdentifier 响应消息。

@@ 10.9.5.5#1 db2861f0
本示例说明用于建立 ResponseOnEvent、请求最近一次测试失败 DTC 的请求消息。表 164 规定了 ResponseOnEvent 请求消息流示例 #4。

@@ 10.9.5.5#2 fdb57ee8
<table><tr><td colspan=2>消息方向</td><td colspan=3>客户端 → 服务器</td></tr><tr><td colspan=2>消息类型</td><td colspan=3>请求</td></tr><tr><td>A_Data 字节</td><td colspan=2>描述（所有值均为十六进制）</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td colspan=2>ResponseOnEvent 请求 SID</td><td>86₁₆</td><td>ROE</td></tr><tr><td>#2</td><td colspan=2>eventTypeRecord [ eventType ] = reportMostRecentDtcOnStatusChange，<br>storageState = doNotStoreEvent，<br>suppressPosRspMsgIndicationBit = FALSE ]</td><td>08₁₆</td><td>RMRDOSC</td></tr><tr><td>#3</td><td colspan=2>eventWindowTime = 无限</td><td>02₁₆</td><td>EWT</td></tr><tr><td>#4</td><td colspan=2>eventTypeParameter #1 [reportType] = reportMostRecentTestFailedDTC</td><td>0D₁₆</td><td>ETP1</td></tr></table>

@@ 10.9.5.5#4 74da29d2
在本示例中建立 response on event 之后，服务器开始监视 DTC 状态中 test failed（Bit0）的变化。如果 DTC 12A104₁₆ 变为 test failed，服务器即发送 response on event：在肯定响应消息中发送服务 19₁₆ 0D₁₆ 的结果以及该测试失败 DTC 的 DTCAndStatusRecord。表 165 规定了 ReadDTCInformation 肯定响应消息流示例 #4。

@@ 10.9.5.5#5 1ae0151e
<table><tr><td colspan=2>消息方向</td><td colspan=3>服务器 → 客户端</td></tr><tr><td colspan=2>消息类型</td><td colspan=3>响应</td></tr><tr><td>A_Data 字节</td><td colspan=2>描述（所有值均为十六进制）</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td colspan=2>ReadDTCInformation 响应 SID</td><td>59₁₆</td><td>RDTCI</td></tr><tr><td>#2</td><td colspan=2>reportMostRecentTestFailedDTC</td><td>0D₁₆</td><td>RMRTFDTC</td></tr><tr><td>#3</td><td colspan=2>DTCStatusAvailabilityMask</td><td>FF₁₆</td><td>DTCSAM</td></tr><tr><td>#4<br>#5<br>#6<br>#7</td><td colspan=2>DTCAndStatusRecord[] = [<br>DTCHighByte<br>DTCMiddleByte<br>DTCLowByte<br>statusOfDTC = testFailed ]</td><td>12₁₆<br>A1₁₆<br>04₁₆<br>01₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr></table>

@@ 10.9.5.6#1 64a64182
本示例说明用于建立 ResponseOnEvent、针对所有置位 confirmedDTC（Bit 3）的 DTC 请求扩展数据记录 12₁₆ 的请求消息。表 166 规定了 ResponseOnEvent 请求消息流示例 #4。

@@ 10.9.5.6#2 d7389a0b
<table><tr><td colspan=2>消息方向</td><td colspan=3>客户端 → 服务器</td></tr><tr><td colspan=2>消息类型</td><td colspan=3>请求</td></tr><tr><td>A_Data 字节</td><td colspan=2>描述（所有值均为十六进制）</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td colspan=2>ResponseOnEvent 请求 SID</td><td>86₁₆</td><td>ROE</td></tr><tr><td>#2</td><td colspan=2>eventTypeRecord [ eventType ] = reportDTCRecordInformationOnDtcStatusChange，<br>storageState = doNotStoreEvent，<br>suppressPosRspMsgIndicationBit = FALSE</td><td>09₁₆</td><td>RDRIODSC</td></tr><tr><td>#3</td><td colspan=2>eventWindowTime = 无限</td><td>02₁₆</td><td>EWT</td></tr><tr><td>#4</td><td colspan=2>eventTypeParameter #1 [DTCStatusMask] = confirmed DTCs（Bit3）</td><td>08₁₆</td><td>ETP1</td></tr><tr><td>#5<br>#6</td><td colspan=2>eventTypeParameter #2 [ReadDTCInformation.SubFunction] = reportDTCExtDataRecordByDTCNumber<br>eventTypeParameter #3 [DTCExtDataRecordNumber]</td><td>06₁₆<br>12₁₆</td><td>ETP2<br>ETP3</td></tr></table>

@@ 10.9.5.6#3 3ab192d0
在本示例中建立 response on event 之后，服务器开始监视 DTC 状态 Bit 3 的变化。如果 DTC 12A104₁₆ 被确认，服务器即发送 response on event：发送服务 19₁₆ 06₁₆ 12₁₆ A1₁₆ 04₁₆ 12₁₆ 的结果，并发送肯定响应消息。表 167 规定了 ReadDTCInformation 肯定响应消息流示例 #1。

@@ 10.9.5.6#5 a8cb7bc3
<table><tr><td colspan=2>消息方向</td><td colspan=3>服务器 → 客户端</td></tr><tr><td colspan=2>消息类型</td><td colspan=3>响应</td></tr><tr><td>A_Data 字节</td><td colspan=2>描述（所有值均为十六进制）</td><td>字节值</td><td>助记符</td></tr><tr><td>#1</td><td colspan=2>ReadDTCInformation 响应 SID</td><td>59₁₆</td><td>RDTCI</td></tr><tr><td>#2</td><td colspan=2>reportDTCExtDataRecordByDTCNumber</td><td>06₁₆</td><td>RDTCEDRBD</td></tr><tr><td>#3<br>#4<br>#5<br>#6</td><td colspan=2>DTCAndStatusRecord[] = [<br>DTCHighByte<br>DTCMiddleByte<br>DTCLowByte<br>statusOfDTC = testFailed, Pending, Confirmed ]</td><td>12₁₆<br>A1₁₆<br>04₁₆<br>0B₁₆</td><td>DTCASR_<br>DTCHB<br>DTCMB<br>DTCLB<br>SODTC</td></tr><tr><td>#7</td><td colspan=2>DTCExtDataRecordNumber#1</td><td>12₁₆</td><td>DTCEDRN</td></tr><tr><td>#8<br>#9</td><td colspan=2>DTCExtDataRecord[]#1 = [<br>extendedData#1 byte#1<br>extendedData#1 byte#2 ]</td><td>03₁₆<br>02₁₆</td><td>DTCSSR_<br>EDD11<br>EDD12</td></tr></table>

