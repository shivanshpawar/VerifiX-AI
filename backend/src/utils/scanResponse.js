const { publicSignals, unsuitableReportText } = require('./scanSignals');
const { fallback } = require('../services/geminiReport.service');

// Both live responses and saved history pass through the same allowlist.
// Keep the stored snapshot intact when an older explanation needs replacing.
function scanResponse(result) {
  const { verdict, scorePercent, signals, modelSummary, excludedSignals, fileInfo } = result;
  let { report, reportStatus } = result;
  if (report && unsuitableReportText(JSON.stringify(report))) {
    report = fallback(result);
    reportStatus = 'fallback';
  }
  return {
    verdict, scorePercent, signals: publicSignals(signals), excludedSignals,
    modelSummary: modelSummary && { verdict: modelSummary.verdict, scorePercent: modelSummary.scorePercent },
    fileInfo: fileInfo && {
      format: fileInfo.format, width: fileInfo.width, height: fileInfo.height,
      frames: fileInfo.frames, exifPresent: fileInfo.exifPresent,
    },
    reportStatus,
    report: report && {
      summary: report.summary,
      what_this_means: report.what_this_means,
      recommended_action: report.recommended_action,
    },
  };
}

module.exports = { scanResponse };
