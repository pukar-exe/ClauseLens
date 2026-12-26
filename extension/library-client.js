async function libraryRequest(action, report) {
  const reply = await chrome.runtime.sendMessage({type:"library-request", action, report});
  if (reply?.error) throw new AnalyzerError("WEBSITE", reply.error);
  return reply;
}

async function libraryAccount() {
  const reply = await libraryRequest("user");
  if (!reply || reply.offline) return null;
  const request = async (action, report) => {
    const answer = await libraryRequest(action, report);
    if (answer.offline) throw new AnalyzerError("WEBSITE", "Reconnect the website and try again.");
    return answer.result;
  };
  return {
    getCurrentUser: async () => reply.result,
    getReports: () => request("reports"),
    saveReport: report => request("save", report)
  };
}
