/**
 * dsh-localdesk — Client half.
 *
 * One page fed by `/dsh-localdesk/state`. The Host owns grouping, ordering and
 * statuses; this file only localizes and renders, and routes clicks to either
 * `uiWorkspace.openSession` (DSH) or the allowlisted `/dsh-localdesk/open`.
 */
window.__ModuleLoader__.load({
  id: 'dsh-localdesk',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dsh-localdesk'
    const VERSION = '0.16.0'
    const POLL_MS = 2500

    const EN = {
      title: 'My desk',
      subtitle: 'Everything running or recently changed on this machine',
      refresh: 'Refresh',
      sources: 'Sources',
      sourcesFixed: 'always on',
      updated: 'updated',
      loading: 'Reading local sources…',
      failed: 'Could not read the desk',
      stale: 'Showing the last successful read',
      emptyTitle: 'Nothing is running locally',
      emptyHint: 'Sessions, jobs, schedules, goals, Team tasks and local apps appear here once they exist.',
      statItems: 'Items',
      statRunning: 'Running',
      statExecuting: 'Executing',
      statWaitingMe: 'Waiting on me',
      statApps: 'Apps open',
      statWaiting: 'Waiting',
      statChanged: 'Changed 5m',
      statSources: 'Sources',
      kindSession: 'Sessions',
      kindWorkspace: 'Workspace',
      kindProject: 'Project',
      kindMachine: 'This machine',
      kindJob: 'Background jobs',
      kindSchedule: 'Scheduled tasks',
      kindGoal: 'Goals',
      kindTeamTask: 'Team tasks',
      kindProcess: 'Local apps',
      kindCodex: 'Codex sessions',
      kindAntigravity: 'Antigravity',
      kindClaude: 'Claude Code',
      kindMyFlicker: 'MyFlicker sessions',
      kindKim: 'Kim unread',
      observedCompletion: 'Observed done',
      kindChannel: 'WeChat channel',
      kindFile: 'App data changes',
      kindItems: 'Items',
      statusChanged: 'changed',
      sourceDsh: 'DSH',
      sourceProcess: 'Processes',
      sourceCodex: 'Codex',
      sourceAntigravity: 'Antigravity',
      sourceClaude: 'Claude Code',
      sourceKim: 'Kim',
      sourceMyFlicker: 'MyFlicker',
      sourceWechat: 'WeChat',
      sourceFiles: 'App data',
      scopeProcess: 'this process',
      scopeMachine: 'this machine',
      statusRunning: 'running',
      statusScheduled: 'scheduled',
      statusWaiting: 'waiting',
      statusIdle: 'idle',
      statusDone: 'done',
      statusFailed: 'failed',
      statusUnknown: 'unknown',
      statusNow: 'just now',
      statusTextBlocked: 'blocked',
      statusTextComplete: 'complete',
      statusTextSubagent: 'subagent',
      statusTextCompleted: 'completed',
      statusTextKilled: 'killed',
      statusTextStopping: 'stopping',
      statusTextPaused: 'paused',
      statusTextEnded: 'ended',
      statusTextActive: 'active',
      statusTextInProgress: 'in progress',
      statusTextPending: 'pending',
      sourceError: 'source failed',
      openFailed: 'Could not open the target',
      actionFailed: 'Could not update attention',
      hidden: 'more not shown',
      footer: 'Read-only · refreshes every 2.5s',
      islandTitle: 'My desk',
      islandRun: 'executing',
      islandWait: 'waiting on me',
      islandReview: 'to review',
      islandChanged: 'changed',
      islandOpen: 'Open desk',
      islandHint: 'Esc to close',
      islandEmpty: 'Nothing to show',
      islandPreviewHint: 'click to expand',
      groupItems: 'items',
      islandStaleFlag: 'restart',
      islandSourceFlag: 'source error',
      searchPlaceholder: 'Filter by title, path, or owner',
      filterAll: 'All',
      filterRunning: 'Running',
      filterWaiting: 'Waiting',
      filterChanged: 'Changed',
      filterReview: 'To review',
      filterSnoozed: 'Snoozed',
      review: 'To review',
      pinned: 'Pinned',
      pin: 'Pin',
      unpin: 'Unpin',
      snooze: 'Later',
      snoozed: 'Snoozed',
      unsnooze: 'Restore now',
      snooze30: '30 minutes',
      snooze2h: '2 hours',
      snoozeMorning: 'Tomorrow 9:00',
      muteKim: 'Mute',
      unmuteKim: 'Unmute',
      mutedKim: 'Muted conversations',
      waitingOnMe: 'Waiting on me',
      waitingApproval: 'Approval',
      waitingQuestion: 'Question',
      reviewAll: 'Mark all reviewed',
      reviewOne: 'Mark reviewed',
      reviewSeen: 'Seen',
      coverage: 'Harness coverage',
      coverageOn: 'on',
      coverageOff: 'off',
      coverageUnsupported: 'not adapted',
      coverageMissing: 'not detected',
      noMatch: 'Nothing matches this filter',
      hostStale: 'The Host half is older than this page',
      hostStaleHint: 'restart DSH to load the current sources. Until then this desk shows what the old Host still returns.',
    }

    const ZH = {
      title: '我的工作台',
      subtitle: '这台机器上正在跑、以及刚发生过变动的一切',
      refresh: '刷新',
      sources: '数据源',
      sourcesFixed: '始终启用',
      updated: '更新于',
      loading: '正在读取本机源…',
      failed: '读不到工作台',
      stale: '正在显示上一次成功读取的数据',
      emptyTitle: '本机现在没有在跑的东西',
      emptyHint: '会话、作业、定时任务、目标、团队任务和本机应用一出现，就会列在这里。',
      statItems: '条目',
      statRunning: '运行中',
      statExecuting: '执行中',
      statWaitingMe: '等我',
      statApps: '应用开着',
      statWaiting: '等待',
      statChanged: '5 分钟变动',
      statSources: '源',
      kindSession: '会话',
      kindWorkspace: '项目',
      kindProject: '项目',
      kindMachine: '本机',
      kindKim: 'Kim 未读',
      observedCompletion: '观察到完成',
      kindJob: '后台作业',
      kindSchedule: '定时任务',
      kindGoal: '目标',
      kindTeamTask: '团队任务',
      kindProcess: '本机应用',
      kindCodex: 'Codex 会话',
      kindAntigravity: 'Antigravity',
      kindClaude: 'Claude Code',
      kindMyFlicker: 'MyFlicker 会话',
      kindChannel: '微信渠道',
      kindFile: '应用数据变动',
      kindItems: '条目',
      statusChanged: '有变动',
      sourceDsh: 'DSH',
      sourceProcess: '进程',
      sourceCodex: 'Codex',
      sourceAntigravity: 'Antigravity',
      sourceClaude: 'Claude Code',
      sourceKim: 'Kim',
      sourceMyFlicker: 'MyFlicker',
      sourceWechat: '微信',
      sourceFiles: '应用数据',
      scopeProcess: '本进程',
      scopeMachine: '本机',
      statusRunning: '运行中',
      statusScheduled: '已排期',
      statusWaiting: '等待',
      statusIdle: '空闲',
      statusDone: '完成',
      statusFailed: '失败',
      statusUnknown: '未知',
      statusNow: '刚刚',
      statusTextBlocked: '被阻塞',
      statusTextComplete: '已完成',
      statusTextSubagent: '子代理',
      statusTextCompleted: '已完成',
      statusTextKilled: '已终止',
      statusTextStopping: '停止中',
      statusTextPaused: '已暂停',
      statusTextEnded: '已结束',
      statusTextActive: '启用',
      statusTextInProgress: '进行中',
      statusTextPending: '待领取',
      sourceError: '源读取失败',
      openFailed: '打不开目标',
      actionFailed: '动作没有生效',
      hidden: '条未显示',
      footer: '只读 · 每 2.5 秒刷新一次',
      islandTitle: '我的工作台',
      islandRun: '执行中',
      islandWait: '等我',
      islandReview: '待 review',
      islandChanged: '有变动',
      islandOpen: '打开工作台',
      islandHint: 'Esc 收起',
      islandEmpty: '暂时没有可显示的',
      islandPreviewHint: '点击展开',
      groupItems: '项',
      islandStaleFlag: '重启生效',
      islandSourceFlag: '源异常',
      searchPlaceholder: '按标题、路径或归属筛选',
      filterAll: '全部',
      filterRunning: '在跑',
      filterWaiting: '等待',
      filterChanged: '有变动',
      filterReview: '待 review',
      filterSnoozed: '稍后提醒',
      review: '待 review',
      pinned: '置顶',
      pin: '置顶',
      unpin: '取消置顶',
      snooze: '稍后',
      snoozed: '已延迟',
      unsnooze: '立即恢复',
      snooze30: '30 分钟',
      snooze2h: '2 小时',
      snoozeMorning: '明早 9:00',
      muteKim: '静音',
      unmuteKim: '恢复',
      mutedKim: '已静音会话',
      waitingOnMe: '等我',
      waitingApproval: '待审批',
      waitingQuestion: '待回答',
      reviewAll: '全部已看',
      reviewOne: '标记已看',
      reviewSeen: '已看',
      coverage: 'Harness 覆盖',
      coverageOn: '已接入',
      coverageOff: '已关闭',
      coverageUnsupported: '未适配',
      coverageMissing: '未检测到',
      noMatch: '没有匹配的条目',
      hostStale: 'Host 端版本比页面旧',
      hostStaleHint: '重启 DSH 才会加载当前的源；在那之前只能看到旧 Host 返回的内容。',
    }

    const CSS = `
      .md-root{height:100%;overflow-y:auto;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
      .md-inner{max-width:1060px;margin:0 auto;padding:22px 26px 32px;display:flex;flex-direction:column;gap:16px}
      .md-head{display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap}
      .md-headtext{flex:1 1 260px;min-width:0;display:flex;flex-direction:column;gap:3px}
      .md-h1{margin:0;font-size:20px;font-weight:650;letter-spacing:-0.012em}
      .md-sub{font-size:12.5px;color:var(--dsw-alias-label-secondary)}
      .md-actions{flex:0 0 auto;margin-left:auto;display:flex;align-items:center;gap:8px;padding-top:2px}
      .md-btn{appearance:none;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1;padding:7px 11px;border-radius:8px;cursor:pointer}
      .md-btn:hover{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2)}
      .md-updated{font-size:11.5px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
      .md-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:10px}
      .md-stat{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:2px;transition:border-color .15s ease}
      .md-stat:hover{border-color:var(--dsw-alias-border-l2)}
      .md-statvalue{font-size:21px;font-weight:650;letter-spacing:-0.02em;font-variant-numeric:tabular-nums;line-height:1.15}
      .md-statlabel{font-size:11.5px;color:var(--dsw-alias-label-secondary)}
      .md-card{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:12px;overflow:hidden}
      .md-cardhead{display:flex;align-items:baseline;gap:8px;padding:11px 14px;flex-wrap:wrap}
      .md-cardtitle{font-size:13.5px;font-weight:600}
      .md-count{font-size:11px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:1px 7px}
      .md-scope{margin-left:auto;font-size:11px;color:var(--dsw-alias-label-secondary);display:inline-flex;align-items:center;gap:5px}
      .md-cardhead--click{cursor:pointer}
      .md-cardhead--click:hover{background:var(--dsw-alias-bg-layer-2)}
      .md-cardhead--review{background:color-mix(in srgb, var(--dsw-alias-brand-primary) 5%, transparent);box-shadow:inset 2px 0 0 var(--dsw-alias-brand-primary)}
      .md-cardhead--waiting{background:color-mix(in srgb, var(--dsw-alias-state-warning-primary,#d97706) 6%, transparent);box-shadow:inset 2px 0 0 var(--dsw-alias-state-warning-primary,#d97706)}
      .md-pinned{border-color:var(--dsw-alias-brand-primary)}
      .md-kind{font-size:10px;line-height:1;color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:2px 6px;white-space:nowrap}
      .md-kindchip{flex:none;font-size:10px;line-height:1;color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:1px 5px;white-space:nowrap}
      .md-row{position:relative;display:flex;align-items:center;gap:10px;padding:9px 14px;border-top:1px solid var(--dsw-alias-border-l1);transition:background .12s ease}
      .md-row::before{content:'';position:absolute;left:0;top:8px;bottom:8px;width:2px;border-radius:2px;background:transparent;transition:background .12s ease}
      .md-row--click{cursor:pointer}
      .md-row--click:hover{background:var(--dsw-alias-bg-layer-2)}
      .md-row--click:hover::before{background:var(--dsw-alias-border-l2)}
      .md-row--click:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
      .md-dot{flex:none;width:7px;height:7px;border-radius:999px}
      .md-row--review{background:color-mix(in srgb, var(--dsw-alias-brand-primary) 5%, transparent);box-shadow:inset 2px 0 0 var(--dsw-alias-brand-primary)}
      .md-row--waiting{background:color-mix(in srgb, var(--dsw-alias-state-warning-primary,#d97706) 6%, transparent);box-shadow:inset 2px 0 0 var(--dsw-alias-state-warning-primary,#d97706)}
      .md-row--pinned{background:color-mix(in srgb, var(--dsw-alias-brand-primary) 4%, transparent)}
      .md-row--snoozed{opacity:.68}
      .md-headsummary{flex-basis:100%;padding-top:2px}
      .md-summary{display:block;font-size:11.5px;line-height:1.35;color:var(--dsw-alias-label-primary);opacity:.82;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
      .md-rowactions{display:inline-flex;gap:4px;align-items:center;flex:none}
      .md-minibtn{appearance:none;font:inherit;font-size:10.5px;line-height:1;padding:3px 6px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
      .md-minibtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
      .md-minibtn:disabled{opacity:.45;cursor:default}
      .md-snoozeselect{appearance:none;font:inherit;font-size:10.5px;line-height:1;padding:3px 5px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;max-width:64px}

      .md-reviewbtn{appearance:none;flex:none;height:22px;padding:0 10px;border-radius:999px;border:1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, transparent);background:color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);color:var(--dsw-alias-brand-primary);font:inherit;font-size:11px;font-weight:600;line-height:1;cursor:pointer;white-space:nowrap}
      .md-reviewbtn:hover{background:color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent);border-color:var(--dsw-alias-brand-primary)}
      .md-reviewflag{flex:none;font-size:10px;font-weight:600;line-height:1;padding:3px 7px;border-radius:999px;color:var(--dsw-alias-brand-primary);background:color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent);border:1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, transparent);white-space:nowrap}
      .md-btn--review{border-color:color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, transparent);color:var(--dsw-alias-brand-primary);background:color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent);font-weight:600}
      .md-btn--review:hover{background:color-mix(in srgb, var(--dsw-alias-brand-primary) 20%, transparent)}
      .md-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px}
      .md-titlerow{display:flex;align-items:center;gap:6px;min-width:0}
      .md-title{flex:0 1 auto;min-width:0;font-size:13px;line-height:1.35;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .md-chips{display:inline-flex;gap:4px;flex:none}
      .md-chip{font-size:10.5px;line-height:1;padding:2px 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);white-space:nowrap}
      .md-meta{font-size:11.5px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .md-side{flex:none;max-width:42%;display:flex;flex-direction:column;align-items:flex-end;gap:2px;text-align:right}
      .md-status{max-width:100%;overflow:hidden;text-overflow:ellipsis;font-size:11.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
      .md-age{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap}
      .md-empty{padding:14px;border-top:1px solid var(--dsw-alias-border-l1);font-size:12.5px;color:var(--dsw-alias-label-secondary)}
      .md-blank{border:1px dashed var(--dsw-alias-border-l2);border-radius:12px;padding:34px 18px;display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center}
      .md-blanktitle{font-size:14px;font-weight:600}
      .md-blankhint{font-size:12.5px;color:var(--dsw-alias-label-secondary);max-width:520px;line-height:1.5}
      .md-error{border:1px solid var(--dsw-alias-state-error-primary);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:3px}
      .md-errortitle{font-size:13px;color:var(--dsw-alias-state-error-primary)}
      .md-errordetail{font-size:11.5px;color:var(--dsw-alias-label-secondary);word-break:break-word}
      .md-more{font-size:11.5px;color:var(--dsw-alias-label-secondary);padding:9px 14px;border-top:1px solid var(--dsw-alias-border-l1)}
      .md-foot{font-size:11.5px;color:var(--dsw-alias-label-secondary);padding-top:2px}
      .md-notice{font-size:11.5px;color:var(--dsw-alias-state-error-primary)}
      .md-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .md-sources{display:flex;flex-wrap:wrap;gap:8px 14px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
      .md-source{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-primary);cursor:pointer}
      .md-source input{margin:0;accent-color:var(--dsw-alias-brand-primary)}
      .md-source--fixed{color:var(--dsw-alias-label-secondary);cursor:default}
      .md-muted{display:flex;flex-wrap:wrap;align-items:center;gap:6px;width:100%;padding-top:4px;border-top:1px solid var(--dsw-alias-border-l1);margin-top:2px}
      .md-muted-title{font-size:11px;color:var(--dsw-alias-label-secondary)}
      .md-muted-item{display:inline-flex;align-items:center;gap:5px;font-size:11px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);border-radius:999px;padding:3px 8px}
      .md-muted-name{max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .md-coverage{display:flex;flex-wrap:wrap;align-items:center;gap:6px;width:100%;padding-top:2px;border-top:1px solid var(--dsw-alias-border-l1);margin-top:2px}
      .md-coverage-title{font-size:11px;color:var(--dsw-alias-label-secondary);margin-right:2px}
      .md-cover{display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);border-radius:999px;padding:3px 8px}
      .md-cover-state{color:var(--dsw-alias-label-secondary);font-size:10.5px}
      .md-search{flex:1 1 220px;min-width:150px;height:30px;padding:0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;outline:none}
      .md-search::placeholder{color:var(--dsw-alias-label-secondary)}
      .md-search:focus{border-color:var(--dsw-alias-brand-primary)}
      .md-filters{display:inline-flex;gap:4px;flex:none}
      .md-chipbtn{appearance:none;font:inherit;font-size:11.5px;line-height:1;padding:6px 9px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);cursor:pointer}
      .md-chipbtn:hover{background:var(--dsw-alias-bg-layer-2)}
      .md-chipbtn--active{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
      .mi-wrap{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:60;display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none}
      .dsh-desk-blurred .mi-wrap{display:none}
      .mi-pill{-webkit-app-region:no-drag;app-region:no-drag;pointer-events:auto;display:inline-flex;align-items:center;gap:8px;height:30px;padding:0 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-overlay);box-shadow:0 2px 10px rgba(0,0,0,.10);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}
      .mi-pill:hover{border-color:var(--dsw-alias-border-l2)}
      .mi-pill:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
      .mi-dot{width:6px;height:6px;border-radius:999px;flex:none;background:var(--dsw-alias-state-success-primary)}
      .mi-dot--error{background:var(--dsw-alias-state-error-primary)}
      .mi-dot--warn{background:var(--dsw-alias-state-warning-primary,#d97706)}
      .mi-preview{-webkit-app-region:no-drag;app-region:no-drag;pointer-events:none;width:min(340px,90vw);border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-overlay);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.14);padding:9px 11px;display:flex;flex-direction:column;gap:5px}
      .mi-previewline{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
      .mi-previewrow{display:flex;align-items:center;gap:7px;min-width:0}
      .mi-previewtitle{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px}
      .mi-previewstatus{flex:none;font-size:10.5px;color:var(--dsw-alias-label-secondary)}
      .mi-previewhint{font-size:10.5px;color:var(--dsw-alias-label-secondary)}
      .mi-flag{font-size:10px;line-height:1;padding:2px 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);white-space:nowrap}
      .mi-flag--error{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
      .mi-metric{display:inline-flex;align-items:baseline;gap:4px;font-variant-numeric:tabular-nums}
      .mi-num{font-weight:650}
      .mi-label{font-size:11px;color:var(--dsw-alias-label-secondary)}
      .mi-metric--run .mi-num{color:var(--dsw-alias-state-success-primary)}
      .mi-metric--wait .mi-num{color:var(--dsw-alias-state-warning-primary,#d97706)}
      .mi-sep{width:1px;height:11px;background:var(--dsw-alias-border-l1)}
      .mi-card{-webkit-app-region:no-drag;app-region:no-drag;pointer-events:auto;width:min(380px,92vw);border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-overlay);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.18);overflow:hidden;display:flex;flex-direction:column}
      .mi-head{display:flex;align-items:baseline;gap:8px;padding:10px 13px 8px}
      .mi-title{font-size:12.5px;font-weight:600}
      .mi-total{margin-left:auto;font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
      .mi-row{display:flex;align-items:center;gap:8px;padding:7px 13px;border:0;border-top:1px solid var(--dsw-alias-border-l1);cursor:pointer;background:transparent;font:inherit;text-align:left;color:inherit;width:100%}
      .mi-row:hover{background:var(--dsw-alias-bg-layer-2)}
      .mi-rowtitle{flex:1 1 auto;min-width:0;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .mi-rowmeta{flex:none;font-size:10.5px;color:var(--dsw-alias-label-secondary)}
      .mi-empty{padding:12px 13px;border-top:1px solid var(--dsw-alias-border-l1);font-size:12px;color:var(--dsw-alias-label-secondary)}
      .mi-foot{display:flex;align-items:center;gap:8px;padding:9px 13px;border-top:1px solid var(--dsw-alias-border-l1)}
      .mi-open{-webkit-app-region:no-drag;app-region:no-drag;appearance:none;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:11.5px;line-height:1;padding:6px 10px;border-radius:7px;cursor:pointer}
      .mi-open:hover{background:var(--dsw-alias-bg-layer-2)}
      .mi-hint{margin-left:auto;font-size:10.5px;color:var(--dsw-alias-label-secondary)}
    `

    const SOURCE_KEYS = {
      dsh: 'sourceDsh',
      codex: 'sourceCodex',
      antigravity: 'sourceAntigravity',
      claude: 'sourceClaude',
      kim: 'sourceKim',
      myflicker: 'sourceMyFlicker',
      wechat: 'sourceWechat',
      files: 'sourceFiles',
      process: 'sourceProcess',
    }
    const SOURCE_IDS = Object.keys(SOURCE_KEYS)

    const KIND_KEYS = {
      session: 'kindSession',
      workspace: 'kindWorkspace',
      project: 'kindProject',
      machine: 'kindMachine',
      kim: 'kindKim',
      job: 'kindJob',
      schedule: 'kindSchedule',
      goal: 'kindGoal',
      'team-task': 'kindTeamTask',
      codex: 'kindCodex',
      antigravity: 'kindAntigravity',
      claude: 'kindClaude',
      channel: 'kindChannel',
      file: 'kindFile',
      process: 'kindProcess',
    }

    const SUCCESS = 'var(--dsw-alias-state-success-primary)'
    const WARN = 'var(--dsw-alias-state-warn-primary)'
    const ERROR = 'var(--dsw-alias-state-error-primary)'
    const IDLE = 'var(--dsw-alias-state-idle-primary)'
    const BRAND = 'var(--dsw-alias-brand-primary)'

    function toneOf(status) {
      if (status === 'running') return SUCCESS
      if (status === 'waiting') return WARN
      if (status === 'scheduled' || status === 'changed') return BRAND
      if (status === 'failed') return ERROR
      return IDLE
    }

    function statusLabel(t, status) {
      const key =
        status === 'running'
          ? 'statusRunning'
          : status === 'scheduled'
            ? 'statusScheduled'
            : status === 'waiting'
              ? 'statusWaiting'
              : status === 'changed'
                ? 'statusChanged'
                : status === 'idle'
                ? 'statusIdle'
                : status === 'done'
                  ? 'statusDone'
                  : status === 'failed'
                    ? 'statusFailed'
                    : 'statusUnknown'
      return t(key)
    }

    function statusTextLabel(t, value) {
      if (typeof value !== 'string' || value.length === 0) return ''
      const key = 'statusText' + value.replace(/(^|[-_])(\w)/g, (_, __, char) => char.toUpperCase())
      const label = t(key)
      return label === key ? value : label
    }

    function ago(t, at, now) {
      if (typeof at !== 'number') return ''
      const seconds = Math.max(0, Math.round((now - at) / 1000))
      if (seconds < 5) return t('statusNow')
      if (seconds < 60) return `${seconds}s`
      const minutes = Math.round(seconds / 60)
      if (minutes < 60) return `${minutes}m`
      return `${Math.round(minutes / 60)}h`
    }

    function useDesk(intervalMs = POLL_MS) {
      const [state, setState] = React.useState({ status: 'loading', data: null, error: null, at: 0 })
      const [tick, setTick] = React.useState(0)
      React.useEffect(() => {
        let alive = true
        let timer = 0
        const load = async () => {
          try {
            const response = await fetch('/dsh-localdesk/state', {
              headers: { accept: 'application/json' },
              cache: 'no-store',
            })
            if (!response.ok) throw new Error('HTTP ' + response.status)
            const data = await response.json()
            if (!alive) return
            setState({ status: 'ready', data, error: null, at: Date.now() })
          } catch (error) {
            if (!alive) return
            setState((previous) => ({
              status: previous.data ? 'stale' : 'failed',
              data: previous.data,
              error: String(error?.message ?? error),
              at: previous.at,
            }))
          }
          const hidden = typeof document !== 'undefined' && document.hidden === true
          if (alive) timer = window.setTimeout(load, hidden ? Math.max(intervalMs, 30000) : intervalMs)
        }
        load()
        return () => {
          alive = false
          window.clearTimeout(timer)
        }
      }, [tick, intervalMs])
      return [state, React.useCallback(() => setTick((value) => value + 1), [])]
    }

    /** One click target for both surfaces. Returns whether the item was actionable. */
    function activateItem(ctx, item, onFail) {
      const jump = item && item.jump
      if (!jump) return false
      try {
        if (jump.kind === 'dsh-session') {
          const ui = ctx && typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : undefined
          if (ui && typeof ui.openSession === 'function') ui.openSession(jump.sessionId)
          return true
        }
        if (jump.kind === 'app' || jump.kind === 'url') {
          fetch('/dsh-localdesk/open', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(jump),
          })
            .then((response) => {
              if (!response.ok && onFail) onFail()
            })
            .catch(() => {
              if (onFail) onFail()
            })
          return true
        }
      } catch {
        if (onFail) onFail()
      }
      return false
    }

    function panelFor(locale) {
      return function DeskPanel(props) {
        const ctx = props && props.ctx
        const [, bump] = React.useState(0)
        const refreshRef = React.useRef(null)
        React.useEffect(() => {
          const off = locale.subscribe(() => bump((value) => value + 1))
          let onFocus
          let onBlur
          if (
            typeof document !== 'undefined' &&
            document.documentElement &&
            typeof window !== 'undefined' &&
            typeof window.addEventListener === 'function'
          ) {
            const root = document.documentElement
            onFocus = () => {
              root.classList.remove('dsh-desk-blurred')
              refreshRef.current?.()
            }
            onBlur = () => root.classList.add('dsh-desk-blurred')
            if (typeof document.hasFocus === 'function' && !document.hasFocus()) root.classList.add('dsh-desk-blurred')
            window.addEventListener('focus', onFocus)
            window.addEventListener('blur', onBlur)
          }
          return () => {
            off?.()
            if (onFocus) window.removeEventListener('focus', onFocus)
            if (onBlur) window.removeEventListener('blur', onBlur)
          }
        }, [])
        const t = locale.bind(NS)
        const [state, refresh] = useDesk()
        refreshRef.current = refresh
        const [notice, setNotice] = React.useState('')
        const [query, setQuery] = React.useState('')
        const [statusFilter, setStatusFilter] = React.useState('all')
        const [showSources, setShowSources] = React.useState(false)

        const data = state.data
        const stats = data?.stats ?? {}
        const sources = Array.isArray(data?.sources) ? data.sources : []
        const sections = Array.isArray(data?.sections) ? data.sections : []
        const now = Date.now()

        const sourceError = (sourceId) => sources.find((source) => source.id === sourceId)?.health?.error
        const hostVersion = typeof data?.version === 'string' ? data.version : ''
        const versionMismatch = hostVersion.length > 0 && hostVersion !== VERSION

        const activate = (item) => {
          activateItem(ctx, item, () => setNotice(t('openFailed')))
        }

        const markReviewed = (id) => {
          fetch('/dsh-localdesk/review', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id }),
          })
            .then(() => refresh())
            .catch(() => setNotice(t('openFailed')))
        }

        const markAllReviewed = () => {
          fetch('/dsh-localdesk/review', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ all: true }),
          })
            .then(() => refresh())
            .catch(() => setNotice(t('openFailed')))
        }

        const actAttention = (action, id, extra = {}) => {
          fetch('/dsh-localdesk/attention', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action, id, ...extra }),
          })
            .then(async (response) => {
              if (!response.ok) {
                let detail = ''
                try {
                  detail = String((await response.json())?.error ?? '')
                } catch {}
                setNotice(`${t('actionFailed')}${detail ? ' · ' + detail : ''}`)
                return
              }
              refresh()
            })
            .catch(() => setNotice(t('openFailed')))
        }

        const kindLabelFor = (item) => {
          if (item.source === 'myflicker') return t('kindMyFlicker')
          return t(KIND_KEYS[item.kind] ?? 'kindItems')
        }

        const rowFor = (item, showKind) => {
          const clickable = Boolean(item.jump)
          const meta = [item.subtitle, ...(Array.isArray(item.meta) ? item.meta : [])]
            .filter((value) => typeof value === 'string' && value.length > 0)
            .join(' · ')
          const waiting = item.waitingOnMe === true
          const side = waiting ? t('waitingOnMe') : statusTextLabel(t, item.statusText) || statusLabel(t, item.status)
          const showSummary = item.summary && (item.needsReview || waiting || item.pinned)
          const actions = []
          if (item.source !== 'files' && item.source !== 'process') {
            actions.push(
              h(
                'button',
                {
                  className: 'md-minibtn',
                  type: 'button',
                  key: 'pin',
                  title: item.pinned ? t('unpin') : t('pin'),
                  onClick: (event) => {
                    event.stopPropagation()
                    actAttention(item.pinned ? 'unpin' : 'pin', item.id)
                  },
                },
                item.pinned ? t('unpin') : t('pin'),
              ),
            )
          }
          if (item.snoozed) {
            actions.push(
              h(
                'button',
                {
                  className: 'md-minibtn',
                  type: 'button',
                  key: 'unsnooze',
                  title: t('unsnooze'),
                  onClick: (event) => {
                    event.stopPropagation()
                    actAttention('unsnooze', item.id)
                  },
                },
                t('unsnooze'),
              ),
            )
          } else if ((item.needsReview || item.status === 'waiting') && !waiting) {
            actions.push(
              h(
                'select',
                {
                  className: 'md-snoozeselect',
                  key: 'snooze',
                  defaultValue: '',
                  title: t('snooze'),
                  onClick: (event) => event.stopPropagation(),
                  onChange: (event) => {
                    event.stopPropagation()
                    const preset = event.currentTarget.value
                    event.currentTarget.value = ''
                    if (preset) actAttention('snooze', item.id, { preset })
                  },
                },
                h('option', { value: '' }, t('snooze') + ' ▾'),
                h('option', { value: '30m' }, t('snooze30')),
                h('option', { value: '2h' }, t('snooze2h')),
                h('option', { value: 'tomorrow-9' }, t('snoozeMorning')),
              ),
            )
          }
          if (item.source === 'kim') {
            actions.push(
              h(
                'button',
                {
                  className: 'md-minibtn',
                  type: 'button',
                  key: 'mute',
                  title: t('muteKim'),
                  onClick: (event) => {
                    event.stopPropagation()
                    actAttention('mute-kim', item.id)
                  },
                },
                t('muteKim'),
              ),
            )
          }
          return h(
            'div',
            {
              key: item.id,
              className:
                'md-row' +
                (clickable ? ' md-row--click' : '') +
                (item.needsReview ? ' md-row--review' : '') +
                (waiting ? ' md-row--waiting' : '') +
                (item.pinned ? ' md-row--pinned' : '') +
                (item.snoozed ? ' md-row--snoozed' : ''),
              role: clickable ? 'button' : undefined,
              tabIndex: clickable ? 0 : undefined,
              title: meta,
              onClick: clickable ? () => activate(item) : undefined,
              onKeyDown: clickable
                ? (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      activate(item)
                    }
                  }
                : undefined,
            },
            h('span', { className: 'md-dot', style: { background: toneOf(waiting ? 'waiting' : item.status) } }),
            h(
              'span',
              { className: 'md-main' },
              h(
                'span',
                { className: 'md-titlerow' },
                showKind ? h('span', { className: 'md-kindchip' }, kindLabelFor(item)) : null,
                item.observedCompletion ? h('span', { className: 'md-kindchip' }, t('observedCompletion')) : null,
                item.pinned ? h('span', { className: 'md-kindchip' }, t('pinned')) : null,
                item.snoozed ? h('span', { className: 'md-kindchip' }, t('snoozed')) : null,
                waiting
                  ? h('span', { className: 'md-kindchip' }, item.waitingKind === 'question' ? t('waitingQuestion') : item.waitingKind === 'approval' ? t('waitingApproval') : t('waitingOnMe'))
                  : null,
                h('span', { className: 'md-title' }, String(item.title ?? '')),
                item.needsReview ? h('span', { className: 'md-reviewflag' }, t('review')) : null,
                Array.isArray(item.tags) && item.tags.length > 0
                  ? h(
                      'span',
                      { className: 'md-chips' },
                      item.tags.map((tag, index) =>
                        h('span', { className: 'md-chip', key: 'tag:' + index }, statusTextLabel(t, tag) || tag),
                      ),
                    )
                  : null,
              ),
              showSummary ? h('span', { className: 'md-summary' }, String(item.summary)) : null,
              meta ? h('span', { className: 'md-meta' }, meta) : null,
            ),
            h(
              'span',
              { className: 'md-side' },
              h('span', { className: 'md-status' }, side),
              typeof item.changedAt === 'number'
                ? h('span', { className: 'md-age' }, ago(t, item.changedAt, now))
                : null,
              actions.length > 0 ? h('span', { className: 'md-rowactions' }, actions) : null,
            ),
            item.needsReview
              ? h(
                  'button',
                  {
                    className: 'md-reviewbtn',
                    type: 'button',
                    title: t('reviewOne'),
                    'aria-label': t('reviewOne'),
                    onClick: (event) => {
                      event.stopPropagation()
                      markReviewed(item.id)
                    },
                  },
                  '✓ ' + t('reviewSeen'),
                )
              : null,
          )
        }


        const sectionTitle = (kind) => t(KIND_KEYS[kind] ?? 'kindItems')

        const needle = query.trim().toLowerCase()
        const matches = (item, pinnedOnly = false) => {
          if (statusFilter === 'snoozed') {
            if (!item.snoozed) return false
          } else {
            if (item.snoozed) return false
            if (item.pinned && !pinnedOnly) return false
          }
          if (statusFilter === 'running' && item.status !== 'running') return false
          if (statusFilter === 'waiting' && item.status !== 'waiting') return false
          if (statusFilter === 'changed' && item.status !== 'changed') return false
          if (statusFilter === 'review' && !item.needsReview) return false
          if (!needle) return true
          const haystack = [item.title, item.subtitle, item.summary, ...(item.meta ?? []), ...(item.tags ?? [])]
            .filter((value) => typeof value === 'string')
            .join(' ')
            .toLowerCase()
          return haystack.includes(needle)
        }
        const filtering = needle.length > 0 || statusFilter !== 'all'
        const allItems = sections.flatMap((section) => section.items ?? [])
        const pinnedItems = allItems.filter((item, index, list) => item.pinned && list.findIndex((candidate) => candidate.id === item.id) === index)
        const visiblePinned = pinnedItems.filter((item) => matches(item, true))

        const allGroups = []
        const groupByOwner = new Map()
        for (const section of sections) {
          for (const item of section.items ?? []) {
            const key = item.ownerId || item.id
            let group = groupByOwner.get(key)
            if (!group) {
              group = {
                id: key,
                title: item.ownerTitle || item.title,
                kind: item.ownerKind || item.kind,
                owner: null,
                items: [],
              }
              groupByOwner.set(key, group)
              allGroups.push(group)
            }
            group.items.push(item)
            if (item.id === key) group.owner = item
          }
        }
        const rankOf = (item) =>
          item.status === 'waiting'
            ? 0
            : item.needsReview
              ? item.reviewRank === 0
                ? 1
                : 2
              : item.status === 'running'
                ? 3
                : item.status === 'changed'
                  ? 4
                  : 5
        const visibleGroups = allGroups
          .map((group) => ({ ...group, items: group.items.filter((item) => matches(item, false)) }))
          .filter((group) => group.items.length > 0)
          .sort((a, b) => {
            const ra = Math.min(...a.items.map(rankOf))
            const rb = Math.min(...b.items.map(rankOf))
            if (ra !== rb) return ra - rb
            const ta = Math.max(...a.items.map((item) => item.changedAt ?? 0))
            const tb = Math.max(...b.items.map((item) => item.changedAt ?? 0))
            return tb - ta
          })

        const stat = (label, value, tone) =>
          h(
            'div',
            { className: 'md-stat', key: 'stat:' + label },
            h('span', { className: 'md-statvalue', style: tone ? { color: tone } : undefined }, String(value ?? 0)),
            h('span', { className: 'md-statlabel' }, label),
          )

        const body = []
        if (state.status === 'loading' && !data) {
          body.push(h('div', { className: 'md-empty', key: 'loading' }, t('loading')))
        } else if (state.status === 'failed' && !data) {
          body.push(
            h(
              'div',
              { className: 'md-error', key: 'failed' },
              h('span', { className: 'md-errortitle' }, t('failed')),
              h('span', { className: 'md-errordetail' }, String(state.error ?? '')),
            ),
          )
        } else if ((stats.items ?? 0) === 0) {
          body.push(
            h(
              'div',
              { className: 'md-blank', key: 'blank' },
              h('span', { className: 'md-blanktitle' }, t('emptyTitle')),
              h('span', { className: 'md-blankhint' }, t('emptyHint')),
            ),
          )
        } else {
          if (versionMismatch) {
            body.push(
              h(
                'div',
                { className: 'md-error', key: 'host-stale' },
                h('span', { className: 'md-errortitle' }, `${t('hostStale')} · v${hostVersion} → v${VERSION}`),
                h('span', { className: 'md-errordetail' }, t('hostStaleHint')),
              ),
            )
          }
          if (state.status === 'stale') {
            body.push(
              h(
                'div',
                { className: 'md-error', key: 'stale' },
                h('span', { className: 'md-errortitle' }, t('stale')),
                h('span', { className: 'md-errordetail' }, String(state.error ?? '')),
              ),
            )
          }
          body.push(
            h(
              'div',
              { className: 'md-stats', key: 'stats' },
              stat(t('review'), stats.review, (stats.review ?? 0) > 0 ? WARN : undefined),
              stat(t('statExecuting'), stats.executing, (stats.executing ?? 0) > 0 ? SUCCESS : undefined),
              stat(t('statWaitingMe'), stats.waiting, (stats.waiting ?? 0) > 0 ? WARN : undefined),
              stat(t('statApps'), stats.apps),
              stat(t('statSources'), `${stats.sourcesOk ?? 0}/${stats.sourcesTotal ?? 0}`),
            ),
          )

          body.push(
            h(
              'div',
              { className: 'md-toolbar', key: 'toolbar' },
              h('input', {
                className: 'md-search',
                type: 'search',
                value: query,
                placeholder: t('searchPlaceholder'),
                'aria-label': t('searchPlaceholder'),
                onChange: (event) => setQuery(event.target.value),
              }),
              h(
                'div',
                { className: 'md-filters' },
                [
                  ['all', t('filterAll')],
                  ['running', t('filterRunning')],
                  ['waiting', t('filterWaiting')],
                  ['changed', t('filterChanged')],
                  ['review', t('filterReview')],
                  ['snoozed', `${t('filterSnoozed')}${(stats.snoozed ?? 0) > 0 ? ' ' + stats.snoozed : ''}`],
                ].map(([value, label]) =>
                  h(
                    'button',
                    {
                      key: 'filter:' + value,
                      type: 'button',
                      className: 'md-chipbtn' + (statusFilter === value ? ' md-chipbtn--active' : ''),
                      'aria-pressed': statusFilter === value,
                      onClick: () => setStatusFilter(value),
                    },
                    label,
                  ),
                ),
              ),
            ),
          )

          if (showSources) {
            const enabled = data?.settings?.sources ?? {}
            const toggle = (id) => {
              const next = enabled[id] === false
              fetch('/dsh-localdesk/settings', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ source: id, enabled: next }),
              })
                .then(() => refresh())
                .catch(() => setNotice(t('openFailed')))
            }
            body.push(
              h(
                'div',
                { className: 'md-sources', key: 'sources' },
                SOURCE_IDS.map((id) =>
                  h(
                    'label',
                    {
                      key: 'source:' + id,
                      className: 'md-source' + (id === 'dsh' ? ' md-source--fixed' : ''),
                      title: id === 'dsh' ? t('sourcesFixed') : id,
                    },
                    h('input', {
                      type: 'checkbox',
                      checked: enabled[id] !== false,
                      disabled: id === 'dsh',
                      onChange: () => toggle(id),
                    }),
                    h('span', null, t(SOURCE_KEYS[id])),
                  ),
                ),
                Array.isArray(data?.settings?.kimMuted) && data.settings.kimMuted.length > 0
                  ? h(
                      'div',
                      { className: 'md-muted' },
                      h('span', { className: 'md-muted-title' }, t('mutedKim')),
                      data.settings.kimMuted.map((entry) =>
                        h(
                          'span',
                          { className: 'md-muted-item', key: 'muted:' + entry.id },
                          h('span', { className: 'md-muted-name' }, entry.title || entry.id),
                          h(
                            'button',
                            {
                              className: 'md-minibtn',
                              type: 'button',
                              onClick: () => actAttention('unmute-kim', entry.id),
                            },
                            t('unmuteKim'),
                          ),
                        ),
                      ),
                    )
                  : null,
                h(
                  'div',
                  { className: 'md-coverage' },
                  h('span', { className: 'md-coverage-title' }, t('coverage')),
                  (Array.isArray(data?.harnesses) ? data.harnesses : []).map((harness) =>
                    h(
                      'span',
                      { className: 'md-cover', key: 'cover:' + harness.id },
                      h('span', { className: 'md-cover-name' }, harness.label),
                      h(
                        'span',
                        { className: 'md-cover-state' },
                        !harness.detected
                          ? t('coverageMissing')
                          : !harness.adapted
                            ? t('coverageUnsupported')
                            : harness.enabled
                              ? t('coverageOn')
                              : t('coverageOff'),
                      ),
                    ),
                  ),
                ),
              ),
            )
          }

          if (filtering && visibleGroups.length === 0 && visiblePinned.length === 0) {
            body.push(h('div', { className: 'md-empty', key: 'nomatch' }, t('noMatch')))
          }

          if (visiblePinned.length > 0) {
            body.push(
              h(
                'section',
                { className: 'md-card md-pinned', key: 'pinned' },
                h(
                  'div',
                  { className: 'md-cardhead' },
                  h('span', { className: 'md-dot', style: { background: WARN } }),
                  h('span', { className: 'md-cardtitle' }, t('pinned')),
                  h('span', { className: 'md-kindchip' }, String(visiblePinned.length)),
                ),
                visiblePinned.map((item) => rowFor(item, true)),
              ),
            )
          }

          for (const group of visibleGroups) {
            const head = group.owner
            const headClickable = Boolean(head && head.jump)
            const headWaiting = Boolean(head?.waitingOnMe)
            const headStatus = head
              ? headWaiting
                ? t('waitingOnMe')
                : statusTextLabel(t, head.statusText) || statusLabel(t, head.status)
              : ''
            body.push(
              h(
                'section',
                { className: 'md-card', key: 'group:' + group.id },
                h(
                  'div',
                  {
                    className:
                      'md-cardhead' +
                      (headClickable ? ' md-cardhead--click' : '') +
                      (head?.needsReview ? ' md-cardhead--review' : '') +
                      (headWaiting ? ' md-cardhead--waiting' : ''),
                    role: headClickable ? 'button' : undefined,
                    tabIndex: headClickable ? 0 : undefined,
                    onClick: headClickable ? () => activate(head) : undefined,
                    onKeyDown: headClickable
                      ? (event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            activate(head)
                          }
                        }
                      : undefined,
                  },
                  h(
                    'span',
                    { className: 'md-dot', style: { background: head ? toneOf(head.status) : IDLE } },
                  ),
                  h('span', { className: 'md-cardtitle' }, String(group.title ?? '')),
                  h('span', { className: 'md-kind' }, t(KIND_KEYS[group.kind] ?? 'kindItems')),
                  head?.observedCompletion ? h('span', { className: 'md-kindchip' }, t('observedCompletion')) : null,
                  headWaiting ? h('span', { className: 'md-kindchip' }, head.waitingKind === 'question' ? t('waitingQuestion') : head.waitingKind === 'approval' ? t('waitingApproval') : t('waitingOnMe')) : null,
                  head?.needsReview ? h('span', { className: 'md-reviewflag' }, t('review')) : null,
                  head?.snoozed ? h('span', { className: 'md-kindchip' }, t('snoozed')) : null,
                  h('span', { className: 'md-count' }, String(group.items.length)),
                  (head?.needsReview || headWaiting || head?.pinned) && head?.summary
                    ? h('span', { className: 'md-summary md-headsummary' }, String(head.summary))
                    : null,
                  headStatus ? h('span', { className: 'md-scope' }, headStatus) : null,
                  head && head.needsReview
                    ? h(
                        'button',
                        {
                          className: 'md-reviewbtn',
                          type: 'button',
                          title: t('reviewOne'),
                          'aria-label': t('reviewOne'),
                          onClick: (event) => {
                            event.stopPropagation()
                            markReviewed(head.id)
                          },
                        },
                        '✓ ' + t('reviewSeen'),
                      )
                    : null,
                  head && !head.pinned
                    ? h(
                        'span',
                        { className: 'md-rowactions' },
                        head.source !== 'files' && head.source !== 'process'
                          ? h(
                              'button',
                              {
                                className: 'md-minibtn',
                                type: 'button',
                                title: head.pinned ? t('unpin') : t('pin'),
                                onClick: (event) => {
                                  event.stopPropagation()
                                  actAttention(head.pinned ? 'unpin' : 'pin', head.id)
                                },
                              },
                              head.pinned ? t('unpin') : t('pin'),
                            )
                          : null,
                        head.snoozed
                          ? h(
                              'button',
                              {
                                className: 'md-minibtn',
                                type: 'button',
                                title: t('unsnooze'),
                                onClick: (event) => {
                                  event.stopPropagation()
                                  actAttention('unsnooze', head.id)
                                },
                              },
                              t('unsnooze'),
                            )
                          : (head.needsReview || head.status === 'waiting') && !head.waitingOnMe
                            ? h(
                                'select',
                                {
                                  className: 'md-snoozeselect',
                                  defaultValue: '',
                                  title: t('snooze'),
                                  onClick: (event) => event.stopPropagation(),
                                  onChange: (event) => {
                                    event.stopPropagation()
                                    const preset = event.currentTarget.value
                                    event.currentTarget.value = ''
                                    if (preset) actAttention('snooze', head.id, { preset })
                                  },
                                },
                                h('option', { value: '' }, t('snooze') + ' ▾'),
                                h('option', { value: '30m' }, t('snooze30')),
                                h('option', { value: '2h' }, t('snooze2h')),
                                h('option', { value: 'tomorrow-9' }, t('snoozeMorning')),
                              )
                            : null,
                        head.source === 'kim'
                          ? h(
                              'button',
                              {
                                className: 'md-minibtn',
                                type: 'button',
                                title: t('muteKim'),
                                onClick: (event) => {
                                  event.stopPropagation()
                                  actAttention('mute-kim', head.id)
                                },
                              },
                              t('muteKim'),
                            )
                          : null,
                      )
                    : null,
                ),
                group.items
                  .filter((item) => !head || item.id !== head.id)
                  .map((item) => rowFor(item, true)),
              ),
            )
          }

          const hiddenTotal = sections.reduce((total, section) => total + (section.hidden ?? 0), 0)
          if (!filtering && hiddenTotal > 0) {
            body.push(h('div', { className: 'md-more', key: 'hidden' }, `+${hiddenTotal} ${t('hidden')}`))
          }

          for (const source of sources) {
            if (!source.health?.error) continue
            body.push(
              h(
                'div',
                { className: 'md-error', key: 'error:' + source.id },
                h('span', { className: 'md-errortitle' }, `${t(source.titleKey)} · ${t('sourceError')}`),
                h('span', { className: 'md-errordetail' }, String(source.health.error)),
              ),
            )
          }
        }

        if (notice) body.push(h('div', { className: 'md-notice', key: 'notice' }, notice))
        body.push(h('div', { className: 'md-foot', key: 'foot' }, t('footer')))

        return h(
          'div',
          { className: 'md-root' },
          h('style', null, CSS),
          h(
            'div',
            { className: 'md-inner' },
            h(
              'div',
              { className: 'md-head' },
              h(
                'div',
                { className: 'md-headtext' },
                h('h1', { className: 'md-h1' }, t('title')),
                h('span', { className: 'md-sub' }, t('subtitle')),
              ),
              h(
                'div',
                { className: 'md-actions' },
                h('span', { className: 'md-updated' }, state.at ? `${t('updated')} ${ago(t, state.at, now)}` : ''),
                stats.review > 0
                  ? h('button', { className: 'md-btn md-btn--review', type: 'button', onClick: markAllReviewed }, `${t('reviewAll')} ${stats.review}`)
                  : null,
                h('button', { className: 'md-btn', type: 'button', 'aria-expanded': showSources, onClick: () => setShowSources((value) => !value) }, t('sources')),
                h('button', { className: 'md-btn', type: 'button', onClick: refresh }, t('refresh')),
              ),
            ),
            body,
          ),
        )
      }
    }

    function islandFor(locale) {
      return function DeskIsland(props) {
        const ctx = props && props.ctx
        const [, bump] = React.useState(0)
        React.useEffect(() => {
          const off = locale.subscribe(() => bump((value) => value + 1))
          let onFocus
          let onBlur
          if (
            typeof document !== 'undefined' &&
            document.documentElement &&
            typeof window !== 'undefined' &&
            typeof window.addEventListener === 'function'
          ) {
            const root = document.documentElement
            onFocus = () => {
              root.classList.remove('dsh-desk-blurred')
              refreshRef.current?.()
            }
            onBlur = () => root.classList.add('dsh-desk-blurred')
            if (typeof document.hasFocus === 'function' && !document.hasFocus()) root.classList.add('dsh-desk-blurred')
            window.addEventListener('focus', onFocus)
            window.addEventListener('blur', onBlur)
          }
          return () => {
            off?.()
            if (onFocus) window.removeEventListener('focus', onFocus)
            if (onBlur) window.removeEventListener('blur', onBlur)
          }
        }, [])
        const [expanded, setExpanded] = React.useState(false)
        const [hovered, setHovered] = React.useState(false)
        const refreshRef = React.useRef(null)
        const hoverTimer = React.useRef(null)
        const clearHoverTimer = () => {
          if (hoverTimer.current) {
            clearTimeout(hoverTimer.current)
            hoverTimer.current = null
          }
        }
        React.useEffect(() => clearHoverTimer, [])
        const [state, refresh] = useDesk(expanded ? POLL_MS : 4000)
        refreshRef.current = refresh
        const rootRef = React.useRef(null)
        const lastOpenRequest = React.useRef(0)
        const t = locale.bind(NS)

        React.useEffect(() => {
          const at = state.data?.deskRequestAt
          if (typeof at !== 'number' || at <= lastOpenRequest.current) return
          lastOpenRequest.current = at
          try {
            const layout = ctx && typeof ctx.get === 'function' ? ctx.get('layout') : undefined
            if (layout && typeof layout.selectPanel === 'function') layout.selectPanel('localdesk')
          } catch {}
        }, [state.data?.deskRequestAt])

        React.useEffect(() => {
          if (!expanded) return
          const close = () => setExpanded(false)
          const onPointer = (event) => {
            if (rootRef.current && !rootRef.current.contains(event.target)) close()
          }
          const onKey = (event) => {
            if (event.key === 'Escape') close()
          }
          document.addEventListener('mousedown', onPointer)
          document.addEventListener('keydown', onKey)
          return () => {
            document.removeEventListener('mousedown', onPointer)
            document.removeEventListener('keydown', onKey)
          }
        }, [expanded])

        const data = state.data
        const stats = data?.stats ?? {}
        const sources = Array.isArray(data?.sources) ? data.sources : []
        const sections = Array.isArray(data?.sections) ? data.sections : []
        const total = stats.items ?? 0
        const activeTotal = sections.reduce(
          (count, section) => count + (section.items ?? []).filter((item) => !item.snoozed).length,
          0,
        )
        const staleHost =
          typeof data?.version === 'string' && data.version.length > 0 && data.version !== VERSION
        const failedSource = sources.find((source) => source.health?.error)
        const failed = state.status === 'failed' || Boolean(failedSource)
        const failing = failed || staleHost
        if (activeTotal === 0 && !failing) return null

        const flag = staleHost
          ? t('islandStaleFlag')
          : failedSource
            ? `${t('islandSourceFlag')} · ${failedSource.id}`
            : failed
              ? t('islandSourceFlag')
              : ''
        const pillTitle = staleHost
          ? `${t('hostStale')} · v${data?.version ?? '?'} → v${VERSION}`
          : flag || t('islandTitle')

        const openDesk = () => {
          setExpanded(false)
          try {
            const layout = ctx && typeof ctx.get === 'function' ? ctx.get('layout') : undefined
            if (layout && typeof layout.selectPanel === 'function') layout.selectPanel('localdesk')
          } catch {}
        }

        const items = []
        for (const section of sections) for (const item of section.items ?? []) if (!item.snoozed) items.push(item)
        const rankOf = (item) =>
          item.pinned
            ? 0
            : item.status === 'waiting'
              ? 1
              : item.needsReview
                ? item.reviewRank === 0
                  ? 2
                  : 3
                : item.status === 'running'
                  ? 4
                  : item.status === 'changed'
                    ? 5
                    : 6
        const groupMap = new Map()
        const groups = []
        for (const item of items) {
          const key = item.ownerId || item.id
          let group = groupMap.get(key)
          if (!group) {
            group = { id: key, title: item.ownerTitle || item.title, owner: null, items: [], changedAt: 0 }
            groupMap.set(key, group)
            groups.push(group)
          }
          group.items.push(item)
          if (item.id === key) group.owner = item
          group.changedAt = Math.max(group.changedAt, item.changedAt ?? 0)
        }
        groups.sort((a, b) => {
          const ra = Math.min(...a.items.map(rankOf))
          const rb = Math.min(...b.items.map(rankOf))
          if (ra !== rb) return ra - rb
          return b.changedAt - a.changedAt
        })
        const top = groups.slice(0, 5)

        const metrics = []
        if (stats.waiting) metrics.push(['wait', stats.waiting])
        if (stats.review) metrics.push(['review', stats.review])
        if (stats.executing) metrics.push(['run', stats.executing])
        if (metrics.length === 0 && stats.changed) metrics.push(['changed', stats.changed])
        if (metrics.length === 0) metrics.push(['total', activeTotal])

        const metricLabel = (key) =>
          key === 'review'
            ? t('islandReview')
            : key === 'run'
            ? t('islandRun')
            : key === 'wait'
              ? t('islandWait')
              : key === 'changed'
                ? t('islandChanged')
                : t('statItems')

        const pill = h(
          'button',
          {
            className: 'mi-pill',
            type: 'button',
            'aria-expanded': expanded,
            title: pillTitle,
            onClick: () => {
              clearHoverTimer()
              setHovered(false)
              setExpanded((value) => !value)
            },
            onMouseEnter: () => {
              if (expanded) return
              clearHoverTimer()
              hoverTimer.current = setTimeout(() => setHovered(true), 120)
            },
            onMouseLeave: () => {
              clearHoverTimer()
              setHovered(false)
            },
          },
          h('span', { className: 'mi-dot' + (failed ? ' mi-dot--error' : staleHost ? ' mi-dot--warn' : '') }),
          metrics.map(([key, value], index) => [
            index > 0 ? h('span', { className: 'mi-sep', key: 'sep:' + key }) : null,
            h(
              'span',
              { className: 'mi-metric mi-metric--' + key, key: 'metric:' + key },
              h('span', { className: 'mi-num' }, String(value)),
              h('span', { className: 'mi-label' }, metricLabel(key)),
            ),
          ]),
          flag
            ? h('span', { className: 'mi-flag' + (failed ? ' mi-flag--error' : ''), key: 'flag' }, flag)
            : null,
        )

        const previewGroup = top[0]
        const previewItem = previewGroup ? previewGroup.owner || previewGroup.items[0] : null
        const previewLine = [
          stats.review ? `${stats.review} ${t('islandReview')}` : '',
          stats.executing ? `${stats.executing} ${t('islandRun')}` : '',
          stats.waiting ? `${stats.waiting} ${t('islandWait')}` : '',
        ]
          .filter(Boolean)
          .join(' · ')
        const preview =
          !expanded && hovered
            ? h(
                'div',
                { className: 'mi-preview', role: 'status' },
                previewLine ? h('div', { className: 'mi-previewline' }, previewLine) : null,
                previewItem
                  ? h(
                      'div',
                      { className: 'mi-previewrow' },
                      h('span', { className: 'mi-dot', style: { background: toneOf(previewItem.status) } }),
                      h('span', { className: 'mi-previewtitle' }, String(previewGroup?.title ?? previewItem.title ?? '')),
                      h('span', { className: 'mi-previewstatus' }, statusTextLabel(t, previewItem.statusText) || statusLabel(t, previewItem.status)),
                    )
                  : h('div', { className: 'mi-previewhint' }, t('islandEmpty')),
                h('div', { className: 'mi-previewhint' }, t('islandPreviewHint')),
              )
            : null

        const card = expanded
          ? h(
              'div',
              { className: 'mi-card', role: 'region', 'aria-label': t('islandTitle') },
              h(
                'div',
                { className: 'mi-head' },
                h('span', { className: 'mi-title' }, t('islandTitle')),
                h('span', { className: 'mi-total' }, String(total)),
              ),
              top.length === 0
                ? h('div', { className: 'mi-empty' }, t('islandEmpty'))
                : top.map((group) => {
                    const target = group.owner || group.items[0]
                    const status = group.items.some((item) => item.needsReview)
                      ? 'waiting'
                      : group.items.some((item) => item.status === 'running')
                        ? 'running'
                        : group.items[0]?.status
                    return h(
                      'button',
                      {
                        className: 'mi-row',
                        type: 'button',
                        key: group.id,
                        title: group.title,
                        onClick: () => {
                          setExpanded(false)
                          activateItem(ctx, target)
                        },
                      },
                      h('span', { className: 'mi-dot', style: { background: toneOf(status) } }),
                      h('span', { className: 'mi-rowtitle' }, String(group.title ?? '')),
                      h('span', { className: 'mi-rowmeta' }, `${group.items.length} ${t('groupItems')}`),
                    )
                  }),
              h(
                'div',
                { className: 'mi-foot' },
                h('button', { className: 'mi-open', type: 'button', onClick: openDesk }, t('islandOpen')),
                h('span', { className: 'mi-hint' }, t('islandHint')),
              ),
            )
          : null

        return h(
          'div',
          { className: 'mi-wrap', ref: rootRef },
          h('style', null, CSS),
          pill,
          preview,
          card,
        )
      }
    }

    function iconFor() {
      return function DeskIcon(props) {
        const size = typeof props?.size === 'number' ? props.size : 20
        return h(
          'svg',
          {
            viewBox: '0 0 24 24',
            width: size,
            height: size,
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.7,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            'aria-hidden': true,
            style: { display: 'block', opacity: props?.active ? 1 : 0.75 },
          },
          h('path', { d: 'M3.5 8.5h17' }),
          h('path', { d: 'M3.5 15.5h17' }),
          h('path', { d: 'M7 5v7' }),
          h('path', { d: 'M12 12v7' }),
          h('path', { d: 'M17 5v7' }),
        )
      }
    }

    function dictionaryFor(id) {
      return String(id).toLowerCase().startsWith('zh') ? ZH : EN
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const locales = ctx.locale.getLocale().locales ?? []
        for (const definition of locales) {
          ctx.effect(
            () => ctx.locale.register(NS, definition.id, dictionaryFor(definition.id)),
            'dsh-localdesk: locale ' + definition.id,
          )
        }
        const t = ctx.locale.bind(NS)
        const wrap = (Component) => (props) => h(Component, { ...props, ctx })
        const Panel = wrap(panelFor(ctx.locale))
        const Icon = iconFor()

        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({ name: 'sidebar.panellist', id: 'localdesk', order: 7, label: () => t('title') }, Icon),
        )
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'localdesk' }, Panel))
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register({ name: 'shell.overlay', id: 'localdesk-island', order: 5 }, wrap(islandFor(ctx.locale))),
        )
      },
    }
  },
})
