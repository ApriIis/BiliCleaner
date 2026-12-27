// ==UserScript==
// @name            BiliCleaner
// @namespace       https://github.com/BiliCleaner
// @version         2.9.17
// @homepageURL     https://github.com/ApriIis/BiliCleaner
// @updateURL       https://raw.githubusercontent.com/ApriIis/BiliCleaner/main/BiliCleaner.user.js
// @downloadURL     https://raw.githubusercontent.com/ApriIis/BiliCleaner/main/BiliCleaner.user.js
// @description     BiliCleaner：按标题、UP 主名称/UID、标签、双重标签、视频分区屏蔽 Bilibili 视频，支持右键添加选中的评论关键词，按精准或包含匹配屏蔽评论，过滤评论区的低等级号、黄豆表情和 @ 评论（楼中楼除外），按白名单清理新粉丝，并支持 TXT/多行文本导入弹幕屏蔽词、弹幕悬浮菜单添加屏蔽、账号屏蔽词管理（搜索/模板导入/自动去重）；支持右键屏蔽 UP 主、隐藏非视频元素。视频标题右键可屏蔽该视频或复制链接；被屏蔽的视频会直接从列表移除。
// @author          BiliCleaner
// @license         CC-BY-NC-SA
// @icon            https://www.bilibili.com/favicon.ico
// @run-at          document-body
// @noframes
// @match           https://www.bilibili.com/*
// @match           https://live.bilibili.com/*
// @match           https://search.bilibili.com/*
// @match           https://space.bilibili.com/*
// @match           https://account.bilibili.com/*
// @match           https://message.bilibili.com/*
// @match           https://t.bilibili.com/*
// @match           https://link.bilibili.com/*
// @grant           GM_registerMenuCommand
// @grant           GM_setValue
// @grant           GM_getValue
// @grant           GM_addStyle
// @grant           GM_xmlhttpRequest
// @connect         api.bilibili.com
// @require         https://cdnjs.cloudflare.com/ajax/libs/vue/3.2.31/vue.global.min.js
// @require         https://cdn.jsdelivr.net/npm/vue@3.2.31/dist/vue.global.min.js
// ==/UserScript==

"use strict";

// --------------------参数变量初始化--------------------

const defaultBlockedParameter = {
    // 屏蔽标题
    blockedTitle_Switch: true,
    blockedTitle_UseRegular: true,
    blockedTitle_Array: [],

    // 屏蔽 UP 主名称或 UID
    blockedNameOrUid_Switch: true,
    blockedNameOrUid_UseRegular: false,
    blockedNameOrUid_Array: [],

    // 屏蔽视频分区
    blockedVideoPartitions_Switch: true,
    blockedVideoPartitions_UseRegular: false,
    blockedVideoPartitions_Array: [],

    // 屏蔽标签
    blockedTag_Switch: true,
    blockedTag_UseRegular: true,
    blockedTag_Array: [],

    // 屏蔽双重标签
    doubleBlockedTag_Switch: true,
    doubleBlockedTag_UseRegular: true,
    doubleBlockedTag_Array: [],

    // 白名单 UP 主和 UID
    whitelistNameOrUid_Switch: false,
    whitelistNameOrUid_Array: [],

    // 评论区
    blockCommentKeywords_Switch: false,
    commentKeywordExact: false,
    blockCommentLevels_Switch: true,
    commentBlockLevels_Array: [1, 2, 3],
    blockCommentEmoji_Switch: true,
    commentBlockEmoji_Array: null,
    blockCommentAtOnly_Switch: false,
    blockCommentAtWithText_Switch: false,

    // 粉丝清理
    fanCleaner_Switch: false,

    // 隐藏非视频元素
    hideNonVideoElements_Switch: true,
};

// 旧参数适配
function oldParameterAdaptation(obj) {
    if (Object.prototype.hasOwnProperty.call(obj, "blockedTitleArray")) {
        obj.blockedTitle_Switch = true;
        obj.blockedTitle_UseRegular = true;
        obj.blockedTitle_Array = obj.blockedTitleArray;
        delete obj.blockedTitleArray;

        obj.blockedNameOrUid_Switch = true;
        obj.blockedNameOrUid_UseRegular = true;
        obj.blockedNameOrUid_Array = obj.blockedNameOrUidArray;
        delete obj.blockedNameOrUidArray;

        obj.blockedTag_Switch = true;
        obj.blockedTag_UseRegular = true;
        obj.blockedTag_Array = obj.blockedTagArray;
        delete obj.blockedTagArray;

        obj.doubleBlockedTag_Switch = true;
        obj.doubleBlockedTag_UseRegular = true;
        obj.doubleBlockedTag_Array = obj.doubleBlockedTagArray;
        delete obj.doubleBlockedTagArray;

        obj.blockedVideoPartitions_Switch = false;
        obj.blockedVideoPartitions_UseRegular = false;
        obj.blockedVideoPartitions_Array = [];

        obj.whitelistNameOrUid_Switch = false;
        obj.whitelistNameOrUid_Array = [];
    }
}

let blockedParameter = GM_getValue("GM_blockedParameter", null);

// 独立保存词库，避免添加关键词时一并提交面板中尚未保存的设置。
const COMMENT_WORDS_KEY = "GM_commentKeywords";
function readCommentWords() {
    const saved = GM_getValue(COMMENT_WORDS_KEY, null);
    if (Array.isArray(saved)) {
        return saved;
    }
    const legacy = blockedParameter?.commentKeywordText;
    if (typeof legacy !== "string" || !legacy.trim()) {
        return [];
    }
    const words = [...new Set(legacy.split(/[\r\n]+/).map((line) => line.trim()).filter(Boolean))];
    GM_setValue(COMMENT_WORDS_KEY, words);
    return words;
}
let commentWords = readCommentWords();

if (!blockedParameter || typeof blockedParameter !== "object") {
    blockedParameter = JSON.parse(JSON.stringify(defaultBlockedParameter));
} else {
    oldParameterAdaptation(blockedParameter);

    // 补齐缺失项
    for (const key of Object.keys(defaultBlockedParameter)) {
        if (blockedParameter[key] === undefined) {
            const defaultValue = defaultBlockedParameter[key];
            blockedParameter[key] = Array.isArray(defaultValue) ? [...defaultValue] : defaultValue;
        }
    }

    // 删除已废弃的设置项
    for (const key of Object.keys(blockedParameter)) {
        if (!Object.prototype.hasOwnProperty.call(defaultBlockedParameter, key)) {
            delete blockedParameter[key];
        }
    }
}

// 评论屏蔽等级规整为 0-6 的数字数组（允许为空，表示不屏蔽任何等级）
if (!Array.isArray(blockedParameter.commentBlockLevels_Array)) {
    blockedParameter.commentBlockLevels_Array = [1, 2, 3];
} else {
    blockedParameter.commentBlockLevels_Array = [
        ...new Set(
            blockedParameter.commentBlockLevels_Array
                .map(Number)
                .filter((level) => Number.isInteger(level) && level >= 0 && level <= 6)
        ),
    ].sort((a, b) => a - b);
}

blockedParameter.fanCleaner_Switch = blockedParameter.fanCleaner_Switch === true;

// 不需要屏蔽视频的页面
const noBlockedVideoUrls = [
    /^https:\/\/www\.bilibili\.com\/anime\//,
    /^https:\/\/live\.bilibili\.com\//,
    /^https:\/\/account\.bilibili\.com\//,
    /^https:\/\/message\.bilibili\.com\//,
    /^https:\/\/t\.bilibili\.com\//,
    /^https:\/\/space\.bilibili\.com\/[0-9]+/,
    /^https:\/\/www\.bilibili\.com\/history/,
    /^https:\/\/link\.bilibili\.com\//,
];

// --------------------样式--------------------

GM_addStyle(`
/* =========================================================
   屏蔽方式：被命中的卡片直接移出布局，由后续视频顶替
   ========================================================= */

.bcvBlockedElement {
    display: none !important;
}

/* =========================================================
   设置面板
   ========================================================= */

#blockedMenuUi {
    --bcv-bg: #17171c;
    --bcv-surface: #1f1f26;
    --bcv-surface-2: #282830;
    --bcv-border: rgba(255, 255, 255, 0.08);
    --bcv-text: #f4f5f7;
    --bcv-text-dim: #9096a3;
    --bcv-accent: #fb7299;
    --bcv-radius: 14px;
    --bcv-radius-sm: 9px;
    --bcv-font: "PingFang SC", "Microsoft YaHei", "Segoe UI", system-ui, -apple-system, sans-serif;

    position: fixed;
    right: 18px;
    bottom: 18px;
    z-index: 2147483000;
    display: flex;
    flex-direction: column;
    width: 470px;
    max-width: calc(100vw - 24px);
    max-height: min(88vh, 1000px);
    background: var(--bcv-bg);
    color: var(--bcv-text);
    border: 1px solid var(--bcv-border);
    border-radius: 16px;
    box-shadow: 0 24px 70px rgba(0, 0, 0, 0.55), 0 2px 10px rgba(0, 0, 0, 0.35);
    overflow: hidden;
    font-family: var(--bcv-font);
    font-size: 14px;
    line-height: 1.5;
    letter-spacing: normal;
    text-align: left;
    animation: bcvPanelIn 0.24s ease-out;
}

@keyframes bcvPanelIn {
    from { opacity: 0; transform: translateY(10px) scale(0.985); }
    to { opacity: 1; transform: none; }
}

#blockedMenuUi *,
#blockedMenuUi *::before,
#blockedMenuUi *::after {
    box-sizing: border-box;
}

#blockedMenuUi button,
#blockedMenuUi input {
    font-family: inherit;
    font-size: inherit;
    line-height: inherit;
    color: inherit;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    outline: none;
    -webkit-appearance: none;
    appearance: none;
}

#blockedMenuUi button {
    cursor: pointer;
}

#blockedMenuUi ::-webkit-scrollbar {
    width: 8px;
    height: 8px;
}
#blockedMenuUi ::-webkit-scrollbar-track {
    background: transparent;
}
#blockedMenuUi ::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.14);
    border-radius: 8px;
}
#blockedMenuUi ::-webkit-scrollbar-thumb:hover {
    background: rgba(255, 255, 255, 0.26);
}

/* ---------- 头部 ---------- */
#blockedMenuUi .bcv-header {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 16px 7px;
    background: transparent;
    cursor: grab;
    touch-action: none;
}

#blockedMenuUi.bcv-dragging,
#blockedMenuUi.bcv-dragging * {
    user-select: none;
}

#blockedMenuUi.bcv-dragging .bcv-header {
    cursor: grabbing;
}

#blockedMenuUi .bcv-heading {
    flex: 1 1 auto;
    min-width: 0;
}

#blockedMenuUi .bcv-title {
    font-size: 19px;
    font-weight: 700;
    letter-spacing: 0.2px;
    color: #fff;
}

#blockedMenuUi .bcv-icon-button {
    flex: 0 0 auto;
    width: 30px;
    height: 30px;
    border-radius: 10px;
    color: var(--bcv-text-dim);
    font-size: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: background 0.15s, color 0.15s;
}
#blockedMenuUi .bcv-icon-button:hover {
    background: rgba(255, 255, 255, 0.07);
    color: #fff;
}

/* ---------- 标签页 ---------- */
#blockedMenuUi .bcv-tabs {
    flex: 0 0 auto;
    display: flex;
    gap: 2px;
    padding: 2px 12px 0;
    border-bottom: 1px solid var(--bcv-border);
}

#blockedMenuUi .bcv-tab {
    position: relative;
    flex: 1 1 0;
    padding: 8px 4px 10px;
    border-radius: 8px 8px 0 0;
    color: var(--bcv-text-dim);
    font-size: 13px;
    font-weight: 500;
    text-align: center;
    transition: color 0.15s, background 0.15s;
}

#blockedMenuUi .bcv-tab:hover {
    color: #fff;
    background: rgba(255, 255, 255, 0.04);
}

#blockedMenuUi .bcv-tab.active {
    color: var(--bcv-accent);
    font-weight: 600;
}

#blockedMenuUi .bcv-tab.active::after {
    content: "";
    position: absolute;
    left: 50%;
    bottom: 0;
    width: 26px;
    height: 2px;
    margin-left: -13px;
    border-radius: 2px;
    background: #fb7299;
}

/* 等级选择与操作按钮 */
#blockedMenuUi .bcv-level-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

#blockedMenuUi .bcv-level {
    height: 32px;
    padding: 0 12px;
    border-radius: 8px;
    background: var(--bcv-surface-2);
    color: var(--bcv-text-dim);
    font-size: 12px;
    font-weight: 600;
    transition: background 0.15s, color 0.15s;
}

#blockedMenuUi .bcv-level:hover {
    color: #fff;
}

#blockedMenuUi .bcv-level.active {
    background: rgba(251, 114, 153, 0.18);
    color: #ffd0dd;
    box-shadow: inset 0 0 0 1px rgba(251, 114, 153, 0.55);
}

#blockedMenuUi .bcv-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

#blockedMenuUi .bcv-action {
    height: 34px;
    padding: 0 12px;
    border-radius: 8px;
    background: var(--bcv-surface-2);
    color: var(--bcv-text);
    font-size: 12.5px;
    transition: background 0.15s;
}

#blockedMenuUi .bcv-action:hover {
    background: #32323d;
}

#blockedMenuUi .bcv-action.primary {
    background: #fb7299;
    color: #241a1f;
    font-weight: 600;
}

#blockedMenuUi .bcv-action.primary:hover {
    background: #ff8aac;
}

#blockedMenuUi .bcv-action.danger {
    color: #ff9aa8;
}

#blockedMenuUi .bcv-action:disabled {
    opacity: 0.5;
    cursor: not-allowed;
}

#blockedMenuUi .bcv-textarea {
    display: block;
    width: 100%;
    min-height: 110px;
    margin-top: 10px;
    padding: 9px 12px;
    border-radius: var(--bcv-radius-sm);
    border: 1px solid transparent;
    background: var(--bcv-surface-2);
    color: var(--bcv-text);
    font-family: inherit;
    font-size: 13px;
    line-height: 1.5;
    resize: vertical;
    outline: none;
}

#blockedMenuUi .bcv-textarea::placeholder {
    color: #6c7280;
}

#blockedMenuUi .bcv-textarea:focus {
    border-color: rgba(251, 114, 153, 0.7);
    background: #2c2c36;
}

#blockedMenuUi .bcv-progress {
    height: 6px;
    margin-top: 10px;
    border-radius: 999px;
    background: #2c2c36;
    overflow: hidden;
}

#blockedMenuUi .bcv-progress-fill {
    height: 100%;
    background: #fb7299;
    transition: width 0.2s ease;
}

#blockedMenuUi .bcv-input,
#blockedMenuUi .bcv-select {
    min-width: 0;
    height: 34px;
    padding: 0 10px;
    border-radius: var(--bcv-radius-sm);
    border: 1px solid transparent;
    background: var(--bcv-surface-2);
    color: var(--bcv-text);
    font-family: inherit;
    font-size: 13px;
    outline: none;
}

#blockedMenuUi .bcv-input::placeholder {
    color: #6c7280;
}

#blockedMenuUi .bcv-input:focus,
#blockedMenuUi .bcv-select:focus {
    border-color: rgba(251, 114, 153, 0.7);
    background: #2c2c36;
}

#blockedMenuUi .bcv-select {
    color-scheme: dark;
    cursor: pointer;
}

#blockedMenuUi .bcv-template-row,
#blockedMenuUi .bcv-rule-add {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
}

#blockedMenuUi .bcv-template-row .bcv-select {
    flex: 1 1 180px;
}

#blockedMenuUi .bcv-template-textarea {
    min-height: 180px;
    margin-top: 8px;
    font-family: Consolas, "SFMono-Regular", monospace;
    font-size: 12px;
    line-height: 1.55;
}

#blockedMenuUi .bcv-rule-add .bcv-select {
    flex: 0 0 90px;
}

#blockedMenuUi .bcv-rule-add .bcv-input {
    flex: 1 1 160px;
}

#blockedMenuUi .bcv-rule-list {
    max-height: 320px;
    margin-top: 10px;
    overflow-y: auto;
    overscroll-behavior: contain;
    border-radius: var(--bcv-radius-sm);
    border: 1px solid rgba(255, 255, 255, 0.06);
    background: var(--bcv-surface-2);
}

#blockedMenuUi .bcv-rule {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
    font-size: 12px;
}

#blockedMenuUi .bcv-rule:last-child {
    border-bottom: 0;
}

#blockedMenuUi .bcv-rule-type {
    flex: 0 0 auto;
    padding: 1px 6px;
    border-radius: 4px;
    background: rgba(251, 114, 153, 0.16);
    color: #fb7299;
    font-size: 11px;
}

#blockedMenuUi .bcv-rule-type.regex {
    background: rgba(120, 170, 255, 0.16);
    color: #86b6ff;
}

#blockedMenuUi .bcv-rule-text {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--bcv-text);
    font-family: Consolas, "SFMono-Regular", monospace;
}

#blockedMenuUi .bcv-rule-del {
    flex: 0 0 auto;
    border: 0;
    background: none;
    color: #ff9aa8;
    font-family: inherit;
    font-size: 12px;
    cursor: pointer;
}

#blockedMenuUi .bcv-rule-edit {
    flex: 0 0 auto;
    border: 0;
    background: none;
    color: #86b6ff;
    font-family: inherit;
    font-size: 12px;
    cursor: pointer;
}

#blockedMenuUi .bcv-rule-del:hover,
#blockedMenuUi .bcv-rule-edit:hover {
    text-decoration: underline;
}

#blockedMenuUi .bcv-rule-empty {
    margin: 0;
    padding: 14px 10px;
}

#blockedMenuUi .bcv-quick-textarea {
    min-height: 140px;
}

#blockedMenuUi .bcv-quick-actions {
    margin-top: 8px;
}

#blockedMenuUi .bcv-quick-template {
    margin-top: 10px;
}

#blockedMenuUi .bcv-quick-template .bcv-select {
    flex: 1 1 auto;
}

#blockedMenuUi .bcv-dm-status {
    margin-top: 10px;
    padding: 9px 11px;
    border-radius: var(--bcv-radius-sm);
    background: rgba(251, 114, 153, 0.07);
    border: 1px solid rgba(251, 114, 153, 0.16);
}

#blockedMenuUi .bcv-dm-status .bcv-progress {
    margin: 0 0 6px;
}

#blockedMenuUi .bcv-dm-status-text {
    margin: 0;
    font-size: 11.5px;
    line-height: 1.5;
    color: #f3d6df;
}

#blockedMenuUi .bcv-saved {
    margin-top: 9px;
    font-size: 12.5px;
    color: #b8bac6;
}
#blockedMenuUi .bcv-saved summary {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 24px;
    cursor: pointer;
    list-style: none;
    user-select: none;
}
#blockedMenuUi .bcv-saved summary::-webkit-details-marker { display: none; }
#blockedMenuUi .bcv-saved summary::before {
    content: "";
    border-left: 6px solid currentColor;
    border-top: 5px solid transparent;
    border-bottom: 5px solid transparent;
    margin-left: 4px;
    transition: transform .15s ease;
}
#blockedMenuUi .bcv-saved[open] summary::before { transform: rotate(90deg); }
#blockedMenuUi .bcv-saved summary:hover,
#blockedMenuUi .bcv-saved[open] summary { color: var(--bcv-accent); }
#blockedMenuUi summary:focus-visible, #blockedMenuUi button:focus-visible {
    outline: 2px solid var(--bcv-accent);
    outline-offset: -2px;
}
#blockedMenuUi .bcv-hidden-count { color: #9499a8; font-size: 12px; }
#blockedMenuUi .bcv-help {
    padding: 10px 14px;
    background: var(--bcv-surface-2);
    font-size: 12.5px;
    line-height: 1.7;
    margin-bottom: 10px;
    border-radius: 10px;
}
#blockedMenuUi .bcv-help-toggle span {
    border: 1.5px solid currentColor;
    border-radius: 50%;
    width: 18px;
    line-height: 16px;
    font-weight: 600;
}
#blockedMenuUi .bcv-help-toggle[aria-expanded=true] { color: var(--bcv-accent); }
#blockedMenuUi .bcv-clear { color: #bcbec9; font-size: 13px; }
#blockedMenuUi .bcv-clear:hover { color: var(--bcv-accent); }
#blockedMenuUi .bcv-quick-textarea { margin-top: 0; }
#blockedMenuUi .bcv-quick-template { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; }
#blockedMenuUi .bcv-quick-template .bcv-select { width: 100%; min-width: 0; }
#blockedMenuUi .bcv-quick-actions .primary { width: 100%; height: 37px; font-size: 14px; }
#blockedMenuUi .bcv-quick-import .bcv-action { padding: 0 10px; }
#blockedMenuUi .bcv-level-row + .bcv-input-line { margin-top: 9px; }
#blockedMenuUi .bcv-grades .bcv-level { flex: 1; padding: 0; }
#blockedMenuUi .bcv-saved .bcv-actions { margin-top: 8px; }
#blockedMenuUi .bcv-section-body .bcv-note { font-size: 12px; color: #b4b6c2; }
#blockedMenuUi .bcv-help-toggle { font-size: 13px; }
#blockedMenuUi .bcv-saved .bcv-rule-list { color: var(--bcv-text); }

#blockedMenuUi .bcv-emoji-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    gap: 6px;
    max-height: 300px;
    margin-top: 8px;
    overflow-y: auto;
    overscroll-behavior: contain;
}

#blockedMenuUi .bcv-emoji {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    padding: 5px 7px;
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: var(--bcv-radius-sm);
    background: var(--bcv-surface-2);
    color: var(--bcv-text);
    font-family: inherit;
    font-size: 11px;
    text-align: left;
    cursor: pointer;
}

#blockedMenuUi .bcv-emoji img {
    flex: 0 0 auto;
    width: 22px;
    height: 22px;
    object-fit: contain;
}

#blockedMenuUi .bcv-emoji span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

#blockedMenuUi .bcv-emoji:hover {
    border-color: rgba(251, 114, 153, 0.45);
}

#blockedMenuUi .bcv-emoji.off {
    opacity: 0.38;
    filter: grayscale(1);
}

/* ---------- 内容区 ---------- */
#blockedMenuUi .bcv-body {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 12px;
    background: var(--bcv-bg);
}

#blockedMenuUi .bcv-tabpanel {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

#blockedMenuUi .bcv-section {
    flex: 0 0 auto;
    background: var(--bcv-surface);
    border: 1px solid var(--bcv-border);
    border-radius: var(--bcv-radius);
    overflow: hidden;
}

#blockedMenuUi .bcv-section-head {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 13px;
}

#blockedMenuUi .bcv-section-titles {
    flex: 1 1 auto;
    min-width: 0;
}

#blockedMenuUi .bcv-section-title {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 15px;
    font-weight: 600;
    color: var(--bcv-text);
}

#blockedMenuUi .bcv-section-desc {
    display: block;
    margin-top: 2px;
    font-size: 11.5px;
    line-height: 1.45;
    color: var(--bcv-text-dim);
}

#blockedMenuUi .bcv-section-body {
    padding: 0 13px 13px;
}

#blockedMenuUi .bcv-q {
    flex: 0 0 auto;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.28);
    color: var(--bcv-text-dim);
    font-size: 10px;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: help;
}

/* ---------- 开关 ---------- */
#blockedMenuUi .bcv-switch {
    position: relative;
    display: block;
    flex: 0 0 auto;
    width: 40px;
    height: 23px;
    cursor: pointer;
}
#blockedMenuUi .bcv-switch input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
    z-index: 2;
}
#blockedMenuUi .bcv-track {
    position: absolute;
    inset: 0;
    border-radius: 999px;
    background: #3a3a45;
    transition: background 0.2s;
}
#blockedMenuUi .bcv-track::after {
    content: "";
    position: absolute;
    top: 3px;
    left: 3px;
    width: 17px;
    height: 17px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
    transition: transform 0.2s;
}
#blockedMenuUi .bcv-switch input:checked + .bcv-track {
    background: #fb7299;
}
#blockedMenuUi .bcv-switch input:checked + .bcv-track::after {
    transform: translateX(17px);
}
#blockedMenuUi .bcv-switch input:focus-visible + .bcv-track {
    box-shadow: 0 0 0 3px rgba(251, 114, 153, 0.35);
}

/* ---------- 输入与按钮 ---------- */
#blockedMenuUi .bcv-input-line {
    display: flex;
    align-items: center;
    gap: 8px;
}

#blockedMenuUi .bcv-input {
    flex: 1 1 auto;
    min-width: 0;
    height: 36px;
    padding: 0 12px;
    border-radius: var(--bcv-radius-sm);
    background: var(--bcv-surface-2);
    border: 1px solid transparent;
    color: var(--bcv-text);
    font-size: 13px;
    transition: border-color 0.15s, background 0.15s;
}
#blockedMenuUi .bcv-input::placeholder {
    color: #6c7280;
}
#blockedMenuUi .bcv-input:focus {
    border-color: rgba(251, 114, 153, 0.7);
    background: #2c2c36;
}

#blockedMenuUi .bcv-mini {
    flex: 0 0 auto;
    height: 36px;
    min-width: 38px;
    padding: 0 10px;
    border-radius: var(--bcv-radius-sm);
    background: var(--bcv-surface-2);
    color: var(--bcv-text-dim);
    font-size: 12px;
    font-weight: 600;
    transition: background 0.15s, color 0.15s;
}
#blockedMenuUi .bcv-mini:hover {
    background: #32323d;
    color: #fff;
}
#blockedMenuUi .bcv-mini.on {
    background: rgba(251, 114, 153, 0.18);
    color: #ffd0dd;
    box-shadow: inset 0 0 0 1px rgba(251, 114, 153, 0.55);
}
#blockedMenuUi .bcv-mini-add {
    color: #fff;
    background: #33333e;
}
#blockedMenuUi .bcv-mini-add:hover {
    background: #3d3d49;
}

/* ---------- 关键词 ---------- */
#blockedMenuUi .bcv-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 9px;
    max-height: 132px;
    overflow-y: auto;
}

#blockedMenuUi .bcv-chip {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    max-width: 100%;
    padding: 3px 4px 3px 9px;
    border-radius: 8px;
    background: #2c2c36;
    border: 1px solid rgba(255, 255, 255, 0.05);
    font-size: 12px;
    color: #dfe1e6;
}

#blockedMenuUi .bcv-chip-text {
    max-width: 210px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

#blockedMenuUi .bcv-chip-del {
    flex: 0 0 auto;
    width: 18px;
    height: 18px;
    border-radius: 5px;
    color: #8b90a0;
    font-size: 13px;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
}
#blockedMenuUi .bcv-chip-del:hover {
    background: rgba(255, 90, 110, 0.18);
    color: #ff9aa8;
}

/* ---------- 底部 ---------- */
#blockedMenuUi .bcv-footer {
    flex: 0 0 auto;
    padding: 11px 12px;
    border-top: 1px solid var(--bcv-border);
    background: var(--bcv-surface);
}

#blockedMenuUi .bcv-footer-row {
    display: flex;
    align-items: center;
    gap: 8px;
}

#blockedMenuUi .bcv-btn {
    height: 36px;
    padding: 0 14px;
    border-radius: 10px;
    background: var(--bcv-surface-2);
    color: var(--bcv-text);
    font-size: 13px;
    font-weight: 500;
    transition: background 0.15s;
}
#blockedMenuUi .bcv-btn:hover {
    background: #32323d;
}
#blockedMenuUi .bcv-btn.primary {
    flex: 1 1 auto;
    background: #fb7299;
    color: #241a1f;
    font-weight: 600;
    box-shadow: none;
}
#blockedMenuUi .bcv-btn.primary:hover {
    background: #ff8aac;
}

/* ---------- 提示 ---------- */
#blockedMenuUi .bcv-toast {
    position: absolute;
    left: 50%;
    bottom: 76px;
    transform: translateX(-50%);
    max-width: calc(100% - 24px);
    padding: 8px 16px;
    border-radius: 999px;
    background: rgba(40, 40, 49, 0.97);
    border: 1px solid var(--bcv-border);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
    color: #fff;
    font-size: 12.5px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: none;
    z-index: 10;
    transition: opacity 0.25s;
}

/* ---------- 右键菜单 ---------- */
.bcvContextMenu {
    position: fixed;
    z-index: 2147483647;
    min-width: 180px;
    padding: 6px;
    background: #1f1f26;
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 10px;
    box-shadow: 0 14px 36px rgba(0, 0, 0, 0.5);
    font-family: "PingFang SC", "Microsoft YaHei", "Segoe UI", system-ui, sans-serif;
    font-size: 13px;
    line-height: 1.5;
    color: #f4f5f7;
}

.bcvContextMenu .bcv-context-title {
    max-width: 240px;
    margin-bottom: 4px;
    padding: 6px 10px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.07);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: #9096a3;
}

.bcvContextMenu button {
    display: block;
    width: 100%;
    padding: 8px 10px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: #f4f5f7;
    font-family: inherit;
    font-size: 13px;
    text-align: left;
    cursor: pointer;
}

.bcvContextMenu button:hover {
    background: rgba(251, 114, 153, 0.16);
}

.bcvContextMenu button[data-action="whitelist"]:hover {
    background: rgba(255, 255, 255, 0.08);
}

/* ---------- B 站弹幕菜单里的导入按钮 ---------- */
.bpx-player-contextmenu .bcv-dm-block-btn > span {
    white-space: nowrap;
}

/* 导入过程中隐藏 B 站的“添加屏蔽词”等 toast */
html.bcv-dm-importing .bpx-player-toast,
html.bcv-dm-importing [class*="toast"],
html.bcv-dm-importing .bpx-player-dm-tip {
    display: none !important;
}

/* ---------- 页面提示 ---------- */
.bcvPageToast {
    position: fixed;
    left: 50%;
    bottom: 34px;
    transform: translateX(-50%);
    z-index: 2147483002;
    max-width: 80vw;
    padding: 8px 16px;
    border-radius: 999px;
    background: rgba(31, 31, 38, 0.97);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
    color: #fff;
    font-family: "PingFang SC", "Microsoft YaHei", "Segoe UI", system-ui, sans-serif;
    font-size: 13px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: none;
}

/* ---------- 隐藏广告 ---------- */
.hideAD {
    display: none !important;
}

@media (min-width: 2060px),
       (min-width: 1560px) and (max-width: 2059.9px),
       (min-width: 1400px) and (max-width: 1559.9px) {
    .recommended-container_floor-aside .container>*:nth-of-type(n + 8),
    .recommended-container_floor-aside .container.is-version8>*:nth-of-type(n + 13) {
        margin-top: 0;
    }
}

@media (min-width: 1300px) and (max-width: 1399.9px),
       (max-width: 1139.9px) {
    .recommended-container_floor-aside .container>*:nth-of-type(n + 6),
    .recommended-container_floor-aside .container.is-version8>*:nth-of-type(n + 13) {
        margin-top: 0;
    }
}

@media (max-width: 520px) {
    #blockedMenuUi {
        right: 8px;
        bottom: 8px;
        width: calc(100% - 16px);
        max-width: calc(100% - 16px);
        max-height: 92vh;
    }

    #blockedMenuUi .bcv-header {
        padding: 13px 12px;
    }

    #blockedMenuUi .bcv-input-line {
        flex-wrap: wrap;
        row-gap: 8px;
    }

    #blockedMenuUi .bcv-input {
        flex: 1 1 100%;
    }

    #blockedMenuUi .bcv-mini {
        flex: 1 1 auto;
    }

    #blockedMenuUi .bcv-section-head {
        gap: 8px;
        padding: 11px;
    }

    #blockedMenuUi .bcv-section-body {
        padding: 0 11px 11px;
    }
}
`);

// --------------------设置面板--------------------

const menuUiHTML = `
<div id="blockedMenuUi">
    <div class="bcv-header">
        <div class="bcv-heading">
            <div class="bcv-title">BiliCleaner</div>
        </div>
        <button type="button" class="bcv-icon-button bcv-help-toggle" aria-label="使用说明" title="使用说明 · v2.9.17" :aria-expanded="tempInputValue.help" @click="tempInputValue.help = !tempInputValue.help"><span>?</span></button>
        <button type="button" class="bcv-icon-button" title="关闭面板" @click="closeButton">✕</button>
    </div>

    <div class="bcv-tabs">
        <button type="button" class="bcv-tab" :class="{ active: tempInputValue.activeTab === 'video' }" @click="tempInputValue.activeTab = 'video'">视频</button>
        <button type="button" class="bcv-tab" :class="{ active: tempInputValue.activeTab === 'comment' }" @click="tempInputValue.activeTab = 'comment'">评论</button>
        <button type="button" class="bcv-tab" :class="{ active: tempInputValue.activeTab === 'fans' }" @click="tempInputValue.activeTab = 'fans'; refreshFanCsrf()">粉丝</button>
        <button type="button" class="bcv-tab" :class="{ active: tempInputValue.activeTab === 'danmaku' }" @click="tempInputValue.activeTab = 'danmaku'; ensureDanmakuRules()">弹幕</button>
    </div>

    <div class="bcv-body" :key="tempInputValue.activeTab">
        <div class="bcv-help" v-if="tempInputValue.help">
            <span v-if="tempInputValue.activeTab === 'video'">多个词用英文逗号分隔。双重标签用 | 连接。启用正则后按表达式匹配，UID 始终精确匹配。白名单优先。修改后点击「保存设置」。</span>
            <span v-else-if="tempInputValue.activeTab === 'comment'">选中文字后右键可复制或屏蔽。精准匹配要求全文相同，包含匹配只需命中一个词。区分大小写。增删词条立即生效，开关和匹配方式需保存。@ 规则仅作用于主评论。</span>
            <span v-else-if="tempInputValue.activeTab === 'danmaku'">在视频页每行输入一个词，正则用 /.../ 包裹。TXT 选择后直接导入。导入后自动核对账号词库，缺失规则最多重试两次。账号词库的增删立即生效。</span>
            <span v-else>先更新白名单，再预览要移出的新粉丝。移出操作无法撤销。</span>
        </div>
        <div class="bcv-tabpanel" v-if="tempInputValue.activeTab === 'video'">
            <bcv-array-rule
                :settings="menuUiSettings"
                switch-key="blockedTitle_Switch"
                regex-key="blockedTitle_UseRegular"
                array-key="blockedTitle_Array"
                title="标题关键词"
                desc="直接读取网页标题，无需请求接口"
                tip="标题中出现关键词时屏蔽；开启正则后，关键词按正则表达式解释"
                placeholder="输入标题关键词"
            ></bcv-array-rule>

            <bcv-array-rule
                :settings="menuUiSettings"
                switch-key="blockedNameOrUid_Switch"
                regex-key="blockedNameOrUid_UseRegular"
                array-key="blockedNameOrUid_Array"
                title="UP 主"
                desc="也可以直接在视频卡片上右键 UP 名字"
                tip="UP 名称按正则（开启后）匹配，UID 始终精确匹配"
                placeholder="名称或 UID"
            ></bcv-array-rule>

            <bcv-array-rule
                :settings="menuUiSettings"
                switch-key="blockedTag_Switch"
                regex-key="blockedTag_UseRegular"
                array-key="blockedTag_Array"
                title="标签"
                desc="需要调用标签接口，请避免频繁刷新"
                tip="视频标签命中关键词时屏蔽；有些「标签」其实是分区名"
                placeholder="输入标签关键词"
            ></bcv-array-rule>

            <bcv-array-rule
                :settings="menuUiSettings"
                switch-key="doubleBlockedTag_Switch"
                regex-key="doubleBlockedTag_UseRegular"
                array-key="doubleBlockedTag_Array"
                title="双重标签"
                desc="两个标签同时命中才屏蔽，例如：原神|鸣潮"
                tip="格式为「标签A|标签B」，两项同时出现才会屏蔽；开启正则后两侧都按正则匹配"
                placeholder="输入「标签A|标签B」"
                mode="double"
            ></bcv-array-rule>

            <bcv-array-rule
                :settings="menuUiSettings"
                switch-key="blockedVideoPartitions_Switch"
                regex-key="blockedVideoPartitions_UseRegular"
                array-key="blockedVideoPartitions_Array"
                title="视频分区"
                desc="需要调用视频接口"
                tip="视频分区命中关键词时屏蔽；分区名以 B 站接口返回的 tname 为准"
                placeholder="输入分区名"
            ></bcv-array-rule>

            <bcv-array-rule
                :settings="menuUiSettings"
                switch-key="whitelistNameOrUid_Switch"
                array-key="whitelistNameOrUid_Array"
                title="UP 主白名单"
                desc="最高优先级，命中后该 UP 的视频不会被屏蔽"
                tip="支持 UP 名称或 UID，精确匹配；也可以在视频卡片上右键 UP 名字加入"
                placeholder="名称或 UID"
            ></bcv-array-rule>

            <bcv-bool-rule
                :settings="menuUiSettings"
                switch-key="hideNonVideoElements_Switch"
                title="隐藏非视频内容"
                desc="去除广告、直播、课堂、综艺、推广等非投稿视频内容"
                tip="包含首页、搜索页、播放页右侧的推广位"
            ></bcv-bool-rule>
        </div>

        <div class="bcv-tabpanel" v-else-if="tempInputValue.activeTab === 'comment'">
            <div class="bcv-section">
                <div class="bcv-section-head">
                    <div class="bcv-section-titles">
                        <span class="bcv-section-title">评论关键词</span>
                    </div>
                    <label class="bcv-switch">
                        <input type="checkbox" aria-label="按关键词屏蔽评论" v-model="menuUiSettings.blockCommentKeywords_Switch">
                        <span class="bcv-track"></span>
                    </label>
                </div>
                <div class="bcv-section-body">
                    <div class="bcv-level-row">
                        <button type="button" class="bcv-level" :class="{ active: menuUiSettings.commentKeywordExact }" :aria-pressed="menuUiSettings.commentKeywordExact" @click="menuUiSettings.commentKeywordExact = true">精准匹配</button>
                        <button type="button" class="bcv-level" :class="{ active: !menuUiSettings.commentKeywordExact }" :aria-pressed="!menuUiSettings.commentKeywordExact" @click="menuUiSettings.commentKeywordExact = false">包含匹配</button>
                    </div>
                    <div class="bcv-input-line">
                        <input class="bcv-input" type="text" aria-label="评论关键词" placeholder="输入屏蔽词" v-model="commentWordInput" @keydown.enter="addCommentWord" spellcheck="false">
                        <button type="button" class="bcv-mini bcv-mini-add" @click="addCommentWord">添加</button>
                    </div>
                    <details class="bcv-saved" v-if="commentWordList.length">
                        <summary>已添加 {{ commentWordList.length }} 个词</summary>
                        <div class="bcv-chips">
                        <span class="bcv-chip" v-for="word in commentWordList" :key="word">
                            <span class="bcv-chip-text" :title="word">{{ word }}</span>
                            <button type="button" class="bcv-chip-del" :aria-label="'删除 ' + word" title="删除" @click="removeCommentWord(word)">×</button>
                        </span>
                        </div>
                    </details>
                </div>
            </div>

            <div class="bcv-section">
                <div class="bcv-section-head">
                    <div class="bcv-section-titles">
                        <span class="bcv-section-title">屏蔽等级</span>
                    </div>
                    <label class="bcv-switch">
                        <input type="checkbox" v-model="menuUiSettings.blockCommentLevels_Switch">
                        <span class="bcv-track"></span>
                    </label>
                </div>
                <div class="bcv-section-body">
                    <div class="bcv-level-row bcv-grades">
                        <button v-for="level in levelOptions" :key="level" type="button" class="bcv-level" :class="{ active: menuUiSettings.commentBlockLevels_Array.includes(level) }" @click="toggleCommentLevel(level)">{{ level }}</button>
                    </div>
                </div>
            </div>

            <div class="bcv-section">
                <div class="bcv-section-head">
                    <div class="bcv-section-titles">
                        <span class="bcv-section-title">表情过滤</span>

                    </div>
                    <label class="bcv-switch">
                        <input type="checkbox" v-model="menuUiSettings.blockCommentEmoji_Switch">
                        <span class="bcv-track"></span>
                    </label>
                </div>
                <div class="bcv-section-body" v-if="menuUiSettings.blockCommentEmoji_Switch">
                    <input class="bcv-input" style="width: 100%;" :title="commentEmojiStatus.text" v-model="commentEmojiSearch" placeholder="搜索表情，如 哦呼、doge">

                    <div class="bcv-actions" style="margin-top: 8px;">
                        <button type="button" class="bcv-action" @click="selectAllCommentEmojis">全选</button>
                        <button type="button" class="bcv-action" @click="clearAllCommentEmojis">全不选</button>
                        <span class="bcv-note">已选 {{ commentEmojiSelectedCount }} / {{ commentEmojiList.length }}</span>
                    </div>

                    <div class="bcv-emoji-list">
                        <button v-for="emoji in filteredCommentEmojis" :key="emoji.text" type="button" class="bcv-emoji" :class="{ off: !isCommentEmojiSelected(emoji.text) }" :title="emoji.text" @click="toggleCommentEmoji(emoji.text)">
                            <img v-if="emoji.url" :src="emoji.url" loading="lazy" alt="">
                            <span>{{ emoji.text }}</span>
                        </button>
                        <p class="bcv-note bcv-rule-empty" v-if="!filteredCommentEmojis.length">没有匹配的表情</p>
                    </div>
                </div>
            </div>

            <bcv-bool-rule
                :settings="menuUiSettings"
                switch-key="blockCommentAtOnly_Switch"
                title="仅含 @ 的评论"
                desc="例如「@某人」「@A @B」，只处理顶层评论"
                tip="楼中楼里的 @ 不会触发这个规则"
            ></bcv-bool-rule>

            <bcv-bool-rule
                :settings="menuUiSettings"
                switch-key="blockCommentAtWithText_Switch"
                title="@ 和文字混合的评论"
                desc="例如「@某人 你好」，只处理顶层评论"
                tip="楼中楼回复前缀里的 @ 不会误伤"
            ></bcv-bool-rule>
        </div>

        <div class="bcv-tabpanel" v-else-if="tempInputValue.activeTab === 'fans'">
            <div class="bcv-section">
                <div class="bcv-section-head">
                    <div class="bcv-section-titles">
                        <span class="bcv-section-title">自动清理新粉丝<span class="bcv-q" title="开启后每 10 分钟检查一次，不在白名单里的粉丝会被移出；默认关闭">?</span></span>
                        <span class="bcv-section-desc">保存后约 5 秒首次检查，保持 B 站页面打开时每 10 分钟检查一次</span>
                    </div>
                    <label class="bcv-switch">
                        <input type="checkbox" v-model="menuUiSettings.fanCleaner_Switch">
                        <span class="bcv-track"></span>
                    </label>
                </div>
            </div>

            <div class="bcv-section">
                <div class="bcv-section-head">
                    <div class="bcv-section-titles">
                        <span class="bcv-section-title">白名单与手动操作</span>
                        <span class="bcv-section-desc">已记录 {{ fanStatus.count }} 人 · {{ fanStatus.text }}</span>
                        <span class="bcv-section-desc">{{ fanStatus.csrf }}</span>
                    </div>
                </div>
                <div class="bcv-section-body">
                    <div class="bcv-actions">
                        <button type="button" class="bcv-action primary" @click="fanInit">更新白名单</button>
                        <button type="button" class="bcv-action" @click="fanCheckManual">手动清理一次</button>
                        <button type="button" class="bcv-action" v-if="!fanStatus.autoCsrf" @click="fanSetCsrf">手动录入 CSRF</button>
                        <button type="button" class="bcv-action danger" @click="fanClearWhitelist">清空白名单</button>
                    </div>
                    <p class="bcv-note">首次使用或从旧版升级，请先更新白名单。当前全部粉丝都会保留，读取不完整时不会保存。手动清理可先预览，自动清理无需确认，移出后不可撤销。</p>
                </div>
            </div>
        </div>

        <div class="bcv-tabpanel" v-else-if="tempInputValue.activeTab === 'danmaku'">
            <div class="bcv-section bcv-quick-import">
                <div class="bcv-section-head">
                    <div class="bcv-section-titles"><span class="bcv-section-title">导入屏蔽词</span></div>
                    <button type="button" class="bcv-clear" :disabled="danmakuStatus.running || danmakuTemplateBusy" @click="danmakuClear">清空</button>
                </div>
                <div class="bcv-section-body">
                    <textarea class="bcv-textarea bcv-quick-textarea" v-model="danmakuInput" spellcheck="false" placeholder="每行一个屏蔽词"></textarea>
                    <div class="bcv-template-row bcv-quick-template">
                        <button type="button" class="bcv-action" :disabled="danmakuStatus.running || danmakuTemplateBusy" @click="danmakuImportFile">TXT 导入</button>
                        <select class="bcv-select" v-model="danmakuTemplateId" :disabled="danmakuStatus.running || danmakuTemplateBusy" @change="danmakuTemplateLoad(danmakuStatus)">
                            <option value="">选择模板</option>
                            <option v-for="group in danmakuTemplateGroups" :key="group.id" :value="group.id">{{ group.title }}（{{ group.patterns.length }} 条）</option>
                        </select>
                        <button type="button" class="bcv-action" v-if="danmakuTemplateText.trim()" :disabled="danmakuStatus.running || danmakuTemplateBusy" @click="danmakuTemplateImport(false, danmakuStatus)">导入模板</button>
                    </div>
                    <div class="bcv-actions bcv-quick-actions">
                        <button type="button" class="bcv-action primary" :disabled="danmakuStatus.running || danmakuTemplateBusy" @click="danmakuImportText">导入并同步</button>
                    </div>
                    <div class="bcv-dm-status" v-if="danmakuStatus.running || danmakuStatus.text">
                        <div class="bcv-progress" v-if="danmakuStatus.running">
                            <div class="bcv-progress-fill" :style="{ width: danmakuStatus.progress + '%' }"></div>
                        </div>
                        <p class="bcv-dm-status-text">{{ danmakuStatus.text }}</p>
                    </div>

                </div>
            </div>

            <div class="bcv-section">
                <div class="bcv-section-head">
                    <span class="bcv-section-title">账号词库</span>
                </div>
                <div class="bcv-section-body">
                    <div class="bcv-input-line">
                        <input class="bcv-input" v-model="danmakuBlockSearch" placeholder="搜索屏蔽词或正则" @input="revealDanmakuResults">
                        <button type="button" class="bcv-action" :disabled="danmakuBlockStatus.loading" @click="danmakuBlockLoad">刷新</button>
                    </div>
                    <div class="bcv-rule-add">
                        <select class="bcv-select" v-model.number="danmakuAddType" :disabled="danmakuBlockStatus.loading">
                            <option :value="0">关键词</option>
                            <option :value="1">正则</option>
                        </select>
                        <input class="bcv-input" v-model="danmakuAddText" spellcheck="false" placeholder="输入内容，正则可粘贴 /.../" @keyup.enter="danmakuRuleAdd">
                        <button type="button" class="bcv-action primary" :disabled="danmakuBlockStatus.loading" @click="danmakuRuleAdd">{{ danmakuEditingRule ? '保存' : '添加' }}</button>
                        <button type="button" class="bcv-action" v-if="danmakuEditingRule" :disabled="danmakuBlockStatus.loading" @click="danmakuRuleEditCancel">取消</button>
                    </div>

                    <details class="bcv-saved" ref="danmakuList" :open="!!danmakuBlockSearch.trim()">
                        <summary>{{ danmakuManagerSummary }}</summary>
                    <div class="bcv-rule-list">
                        <div class="bcv-rule" v-for="rule in filteredDanmakuBlockRules" :key="rule.type + ':' + rule.filter">
                            <span class="bcv-rule-type" :class="{ regex: rule.type === 1 }">{{ rule.type === 1 ? '正则' : '关键词' }}</span>
                            <code class="bcv-rule-text" :title="formatDanmakuRule(rule)">{{ formatDanmakuRule(rule) }}</code>
                            <button type="button" class="bcv-rule-edit" :disabled="danmakuBlockStatus.loading" @click="danmakuRuleEdit(rule)">编辑</button>
                            <button type="button" class="bcv-rule-del" :disabled="danmakuBlockStatus.loading" @click="danmakuRuleDelete(rule)">删除</button>
                        </div>
                        <p class="bcv-note bcv-rule-empty" v-if="!filteredDanmakuBlockRules.length">{{ danmakuBlockStatus.loaded ? "没有匹配的屏蔽词" : "请先读取账号词库" }}</p>
                    </div>

                        <div class="bcv-actions">
                            <button type="button" class="bcv-action danger" :disabled="danmakuBlockStatus.loading || !danmakuBlockKeywordCount" @click="danmakuBlockClear(0)">清空关键词</button>
                            <button type="button" class="bcv-action danger" :disabled="danmakuBlockStatus.loading || !danmakuBlockRegexCount" @click="danmakuBlockClear(1)">清空正则</button>
                        </div>
                    </details>
                    <p class="bcv-note" role="status" v-if="danmakuBlockStatus.text">{{ danmakuBlockStatus.text }}</p>
                </div>
            </div>
            <div class="bcv-section">
                <div class="bcv-section-head">
                    <span class="bcv-section-title">模板编辑</span>
                    <span class="bcv-hidden-count">{{ danmakuTemplateGroups.length }} 类 · {{ danmakuTemplatePatternCount }} 条正则</span>
                </div>
                <div class="bcv-section-body">
                    <select class="bcv-select" style="width: 100%;" v-model="danmakuTemplateId" :disabled="danmakuTemplateBusy" @change="danmakuTemplateLoad(danmakuTemplateStatus)">
                        <option value="">选择模板分类…</option>
                        <option v-for="group in danmakuTemplateGroups" :key="group.id" :value="group.id">{{ group.title }}（{{ group.patterns.length }} 条）</option>
                    </select>

                    <textarea class="bcv-textarea bcv-template-textarea" v-model="danmakuTemplateText" spellcheck="false" placeholder="选择模板后在这里查看和修改，一行一条正则"></textarea>

                    <div class="bcv-actions" style="margin-top: 8px;">
                        <button type="button" class="bcv-action primary" :disabled="danmakuTemplateBusy || !danmakuTemplateText.trim()" @click="danmakuTemplateImport(false, danmakuTemplateStatus)">导入模板</button>
                        <button type="button" class="bcv-action" :disabled="danmakuTemplateBusy" @click="danmakuTemplateImport(true, danmakuTemplateStatus)">导入全部</button>
                        <button type="button" class="bcv-action" :disabled="danmakuTemplateBusy || !danmakuTemplateId" @click="danmakuTemplateLoad(danmakuTemplateStatus)">恢复模板</button>
                    </div>

                    <p class="bcv-note" v-if="danmakuTemplateStatus.text">{{ danmakuTemplateStatus.text }}</p>
                </div>
            </div>
        </div>
    </div>

    <div class="bcv-footer">
        <div class="bcv-footer-row">
            <button type="button" class="bcv-btn primary" @click="saveButton">保存设置</button>
        </div>
    </div>

    <div class="bcv-toast" :style="{ opacity: tempInputValue.promptText_Opacity }">{{ tempInputValue.promptText }}</div>
</div>
`;

function blockedMenuUi() {
    if (window.top !== window.self) {
        return;
    }

    if (document.getElementById("blockedMenuUi")) {
        return;
    }

    const menuUi = document.createElement("div");
    try {
        // Vue 的运行时模板编译器需要从全局作用域读取 Vue。
        const pageWindow = typeof unsafeWindow !== "undefined" ? unsafeWindow : window;
        if (pageWindow.Vue !== Vue) pageWindow.Vue = Vue;
        menuUi.innerHTML = menuUiHTML;
        document.body.appendChild(menuUi);
        mountBiliCleanerMenu();
    } catch (error) {
        menuUi.remove();
        console.error("[BiliCleaner] 设置面板加载失败", error);
        alert("BiliCleaner 设置面板加载失败，请刷新页面后重试。\n" + error.message);
    }
}

function mountBiliCleanerMenu() {
    const { createApp, reactive, toRaw, ref, computed } = Vue;

    // 关键词规则组件
    const BcvArrayRule = {
        name: "BcvArrayRule",
        props: {
            settings: { type: Object, required: true },
            switchKey: { type: String, required: true },
            arrayKey: { type: String, required: true },
            regexKey: { type: String, default: "" },
            title: { type: String, required: true },
            desc: { type: String, default: "" },
            tip: { type: String, default: "" },
            placeholder: { type: String, default: "输入关键词" },
            mode: { type: String, default: "normal" },
        },
        setup(props) {
            const input = ref("");
            const items = computed(() => props.settings[props.arrayKey] || []);

            const add = () => {
                const raw = input.value.trim();
                if (!raw) {
                    return;
                }

                const list = props.settings[props.arrayKey];
                if (!Array.isArray(list)) {
                    return;
                }

                let candidates;

                if (props.mode === "double") {
                    candidates = raw
                        .split(/[,，]/)
                        .map((segment) => segment.split("|").map((part) => part.trim()))
                        .filter((pair) => pair.length === 2 && pair.every((part) => part !== ""))
                        .map((pair) => pair.join("|"));
                } else {
                    candidates = raw
                        .split(/[,，]/)
                        .map((segment) => segment.trim())
                        .filter(Boolean);
                }

                for (const item of candidates) {
                    if (!list.includes(item)) {
                        list.push(item);
                    }
                }

                input.value = "";
            };

            const remove = (index) => {
                const list = props.settings[props.arrayKey];
                if (Array.isArray(list)) {
                    list.splice(index, 1);
                }
            };

            const unit = {
                blockedTitle_Array: "个词", blockedNameOrUid_Array: "位 UP 主",
                blockedTag_Array: "个标签", doubleBlockedTag_Array: "组标签",
                blockedVideoPartitions_Array: "个分区", whitelistNameOrUid_Array: "位 UP 主",
            }[props.arrayKey] || "条";
            return { input, items, add, remove, unit };
        },
        template: `
            <div class="bcv-section">
                <div class="bcv-section-head">
                    <div class="bcv-section-titles">
                        <span class="bcv-section-title" :title="[desc, tip].filter(Boolean).join('。')">{{ title }}</span>
                    </div>
                    <label class="bcv-switch">
                        <input type="checkbox" v-model="settings[switchKey]">
                        <span class="bcv-track"></span>
                    </label>
                </div>
                <div class="bcv-section-body">
                    <div class="bcv-input-line">
                        <input class="bcv-input" type="text" spellcheck="false" :placeholder="placeholder" v-model="input" @keydown.enter.prevent="add">
                        <button type="button" class="bcv-mini" v-if="regexKey" :class="{ on: settings[regexKey] }" :title="settings[regexKey] ? '正则匹配已开启，点击关闭' : '开启正则匹配'" @click="settings[regexKey] = !settings[regexKey]">正则</button>
                        <button type="button" class="bcv-mini bcv-mini-add" @click="add">添加</button>
                    </div>
                    <details class="bcv-saved" v-if="items.length">
                        <summary>已添加 {{ items.length }} {{ unit }}</summary>
                        <div class="bcv-chips">
                        <span class="bcv-chip" v-for="(value, index) in items" :key="index">
                            <span class="bcv-chip-text" :title="value">{{ value }}</span>
                            <button type="button" class="bcv-chip-del" title="删除" @click="remove(index)">×</button>
                        </span>
                        </div>
                    </details>
                </div>
            </div>
        `,
    };

    // 纯开关组件
    const BcvBoolRule = {
        name: "BcvBoolRule",
        props: {
            settings: { type: Object, required: true },
            switchKey: { type: String, required: true },
            title: { type: String, required: true },
            desc: { type: String, default: "" },
            tip: { type: String, default: "" },
        },
        template: `
            <div class="bcv-section">
                <div class="bcv-section-head">
                    <div class="bcv-section-titles">
                        <span class="bcv-section-title" :title="[desc, tip].filter(Boolean).join('。')">{{ title }}</span>
                    </div>
                    <label class="bcv-switch">
                        <input type="checkbox" v-model="settings[switchKey]">
                        <span class="bcv-track"></span>
                    </label>
                </div>
            </div>
        `,
    };

    createApp({
        components: { BcvArrayRule, BcvBoolRule },
        setup() {
            const menuUiSettings = reactive({});

            const tempInputValue = reactive({
                activeTab: "video",
                help: false,
                promptText_Opacity: 0,
                promptText: "",
            });

            const levelOptions = [0, 1, 2, 3, 4, 5, 6];

            const commentWordInput = ref("");
            commentWords = readCommentWords();
            const commentWordList = ref(commentWords);

            const saveCommentWords = (words) => {
                try {
                    GM_setValue(COMMENT_WORDS_KEY, words);
                } catch (error) {
                    showPromptText("词库保存失败，请重试");
                    return false;
                }
                commentWords = words;
                commentWordList.value = words;
                refreshVisibleCommentFilter();
                return true;
            };

            const addCommentWord = (event) => {
                if (event.isComposing || event.keyCode === 229) return;
                event.preventDefault();
                const word = commentWordInput.value.trim();
                if (!word) return showPromptText("请输入屏蔽词");
                const words = readCommentWords();
                if (words.includes(word)) {
                    commentWordList.value = commentWords = words;
                    return showPromptText("该屏蔽词已存在");
                }
                if (saveCommentWords([word, ...words])) {
                    commentWordInput.value = "";
                    showPromptText("已添加屏蔽词");
                }
            };

            const removeCommentWord = (word) => {
                if (saveCommentWords(readCommentWords().filter((item) => item !== word))) {
                    showPromptText("已删除屏蔽词");
                }
            };

            const toggleCommentLevel = (level) => {
                if (!Array.isArray(menuUiSettings.commentBlockLevels_Array)) {
                    menuUiSettings.commentBlockLevels_Array = [];
                }

                const levels = menuUiSettings.commentBlockLevels_Array;
                const index = levels.indexOf(level);

                if (index >= 0) {
                    levels.splice(index, 1);
                } else {
                    levels.push(level);
                    levels.sort((a, b) => a - b);
                }
            };

            let promptTimer = null;
            function showPromptText(text) {
                tempInputValue.promptText = text;
                tempInputValue.promptText_Opacity = 1;

                if (promptTimer) {
                    clearTimeout(promptTimer);
                }

                promptTimer = setTimeout(() => {
                    tempInputValue.promptText_Opacity = 0;
                }, 1500);
            }

            function deepCopy(source, target) {
                for (let key in source) {
                    if (typeof source[key] === "object" && source[key] !== null) {
                        target[key] = Array.isArray(source[key]) ? [] : {};
                        deepCopy(source[key], target[key]);
                    } else {
                        target[key] = source[key];
                    }
                }
            }

            function deepCopyReactiveObject(reactiveObj, targetObj) {
                for (let key in reactiveObj) {
                    const rawValue = toRaw(reactiveObj[key]);

                    if (typeof rawValue === "object" && rawValue !== null) {
                        targetObj[key] = Array.isArray(rawValue) ? [] : {};
                        deepCopyReactiveObject(rawValue, targetObj[key]);
                    } else {
                        targetObj[key] = rawValue;
                    }
                }
            }

            const loadSettings = () => {
                deepCopy(blockedParameter, menuUiSettings);
            };

            const saveButton = () => {
                deepCopyReactiveObject(menuUiSettings, blockedParameter);
                GM_setValue("GM_blockedParameter", blockedParameter);
                refreshVisibleCommentFilter();
                showPromptText("设置已保存");
                FuckYouBilibiliRecommendationSystem();
                scheduleFanCleaner();
            };

            const handleExternalChange = (event) => {
                const detail = event.detail;
                if (!detail || !detail.value) {
                    return;
                }

                if (detail.type === "block") {
                    if (!Array.isArray(menuUiSettings.blockedNameOrUid_Array)) {
                        menuUiSettings.blockedNameOrUid_Array = [];
                    }
                    if (!menuUiSettings.blockedNameOrUid_Array.includes(detail.value)) {
                        menuUiSettings.blockedNameOrUid_Array.push(detail.value);
                    }
                    menuUiSettings.blockedNameOrUid_Switch = true;
                } else if (detail.type === "whitelist") {
                    if (!Array.isArray(menuUiSettings.whitelistNameOrUid_Array)) {
                        menuUiSettings.whitelistNameOrUid_Array = [];
                    }
                    if (!menuUiSettings.whitelistNameOrUid_Array.includes(detail.value)) {
                        menuUiSettings.whitelistNameOrUid_Array.push(detail.value);
                    }
                    menuUiSettings.whitelistNameOrUid_Switch = true;
                }
            };
            window.addEventListener("bcv-settings-changed", handleExternalChange);

            syncCommentPanel = () => {
                commentWordList.value = commentWords;
                menuUiSettings.blockCommentKeywords_Switch = true;
            };

            const closeButton = () => {
                syncCommentPanel = null;
                window.removeEventListener("focus", refreshFanCsrf);
                window.cookieStore?.removeEventListener("change", refreshFanCsrf);
                window.removeEventListener("bcv-settings-changed", handleExternalChange);

                const elementToRemove = document.getElementById("blockedMenuUi");
                if (elementToRemove && elementToRemove.parentNode) {
                    elementToRemove.parentNode.removeChild(elementToRemove);
                }
            };

            const fanStatus = reactive({
                count: getFanWhitelist().length,
                text: fanStatusMessage(),
                csrf: "",
                autoCsrf: false,
            });

            const refreshFanCsrf = () => {
                fanStatus.autoCsrf = !!readFanCookie();
                fanStatus.csrf = fanStatus.autoCsrf ? "CSRF 已自动读取"
                    : getFanCsrf() ? "CSRF 使用手动备用令牌" : "未读取到 CSRF，请先登录 B 站";
            };
            refreshFanCsrf();
            window.addEventListener("focus", refreshFanCsrf);
            window.cookieStore?.addEventListener("change", refreshFanCsrf);

            const refreshFanStatus = (message) => {
                fanStatus.count = getFanWhitelist().length;
                if (message) {
                    fanStatus.text = message;
                }
            };

            const fanInit = async () => {
                if (!confirm("记录当前全部粉丝为白名单？\n之后不在白名单里的粉丝会被清理。")) {
                    return;
                }

                fanStatus.text = "正在读取粉丝列表…";
                const result = await initFanWhitelist();
                refreshFanStatus(result.message);
                showPromptText(result.message);
            };

            const fanCheckManual = async () => {
                fanStatus.text = "正在检查粉丝列表…";
                const result = await runFanCleanup(true);
                refreshFanStatus(result.message);
                showPromptText(result.message);
            };

            const fanClearWhitelist = () => {
                if (!confirm("确定清空白名单？清空后自动清理不会删除任何人。")) {
                    return;
                }

                GM_setValue(FAN_WHITELIST_KEY, null);
                refreshFanStatus("白名单已清空");
                showPromptText("白名单已清空");
            };

            const fanSetCsrf = () => {
                const value = prompt("请输入 bili_jct（32 位）。\nF12 → Application → Cookies → bili_jct");
                if (!value) {
                    return;
                }

                const token = value.trim();
                if (!/^[0-9a-zA-Z]{32}$/.test(token)) {
                    showPromptText("令牌格式不正确");
                    return;
                }

                GM_setValue(FAN_CSRF_KEY, token);
                refreshFanCsrf();
                showPromptText("令牌已保存");
            };

            const danmakuInput = ref("");
            const danmakuStatus = reactive({
                running: false,
                progress: 0,
                text: "",
            });

            const runDanmakuImport = async (text) => {
                if (danmakuStatus.running) {
                    return;
                }

                const words = splitDanmakuWords(text);
                if (!words.length) {
                    danmakuStatus.text = "没有可导入的屏蔽词";
                    showPromptText(danmakuStatus.text);
                    return;
                }

                danmakuStatus.running = true;
                danmakuStatus.progress = 0;
                danmakuStatus.text = `准备导入 ${words.length} 条…`;

                try {
                    const result = await addDanmakuWords(words, (done, total, phase) => {
                        danmakuStatus.progress = Math.round((done / total) * 90);
                        danmakuStatus.text = phase || `正在导入 ${done}/${total}`;
                    });
                    danmakuStatus.text = result.message;
                    if (result.rules) setDanmakuBlockRules(result.rules);
                    if (result.ok) danmakuStatus.progress = 100;
                } catch (error) {
                    danmakuStatus.text = "导入失败：" + error.message;
                } finally {
                    danmakuStatus.running = false;
                }
                showPromptText(danmakuStatus.text);
            };

            const danmakuImportText = () => {
                runDanmakuImport(danmakuInput.value);
            };

            const danmakuImportFile = () => {
                const fileInput = document.createElement("input");
                fileInput.type = "file";
                fileInput.accept = ".txt,text/plain";

                fileInput.onchange = async () => {
                    const file = fileInput.files && fileInput.files[0];
                    if (!file) {
                        return;
                    }

                    try {
                        const text = await file.text();
                        await runDanmakuImport(text);
                    } catch (error) {
                        danmakuStatus.text = "读取文件失败";
                        showPromptText("读取文件失败");
                    }
                };

                fileInput.click();
            };

            const danmakuClear = () => {
                danmakuInput.value = "";
            };

            const danmakuBlockStatus = reactive({
                loaded: false,
                loading: false,
                text: "",
            });
            const danmakuBlockRules = reactive([]);
            const danmakuBlockSearch = ref("");
            const danmakuAddType = ref(0);
            const danmakuAddText = ref("");
            const danmakuTemplateId = ref("");
            const danmakuTemplateText = ref("");
            const danmakuEditingRule = ref(null);
            const danmakuTemplateStatus = reactive({ text: "" });
            const danmakuTemplateBusy = ref(false);
            const danmakuList = ref(null);
            const revealDanmakuResults = (event) => {
                if (danmakuList.value && event.target.value.trim()) danmakuList.value.open = true;
            };

            const danmakuBlockKeywordCount = computed(
                () => danmakuBlockRules.filter((rule) => rule.type === 0).length
            );
            const danmakuBlockRegexCount = computed(
                () => danmakuBlockRules.filter((rule) => rule.type === 1).length
            );
            const danmakuTemplatePatternCount = computed(() =>
                DANMAKU_TEMPLATE_GROUPS.reduce((total, group) => total + group.patterns.length, 0)
            );
            const danmakuManagerSummary = computed(() => {
                if (!danmakuBlockStatus.loaded) return danmakuBlockStatus.loading ? "正在读取…" : "尚未读取";
                if (danmakuBlockSearch.value.trim()) return `匹配 ${filteredDanmakuBlockRules.value.length} / ${danmakuBlockRules.length} 条规则`;
                return `已添加 ${danmakuBlockRules.length} 条规则`;
            });

            const filteredDanmakuBlockRules = computed(() => {
                const keyword = danmakuBlockSearch.value.trim().toLowerCase();
                if (!keyword) {
                    return danmakuBlockRules;
                }

                return danmakuBlockRules.filter((rule) => {
                    const text = String(rule.filter || "").toLowerCase();
                    const typeText = Number(rule.type) === 1 ? "正则 regex" : "关键词 keyword";
                    return text.includes(keyword) || typeText.includes(keyword);
                });
            });

            const setDanmakuBlockRules = (rules) => {
                const list = (Array.isArray(rules) ? rules : [])
                    .filter((rule) => Number(rule.type) === 0 || Number(rule.type) === 1)
                    .map((rule) => ({
                        type: Number(rule.type),
                        filter: String(rule.filter || ""),
                        id: rule.id,
                    }))
                    .filter((rule) => rule.filter)
                    .sort((a, b) => a.type - b.type || a.filter.localeCompare(b.filter));

                danmakuBlockStatus.loaded = true;
                danmakuBlockRules.splice(0, danmakuBlockRules.length, ...list);
            };

            const getDanmakuBlockCsrf = () => {
                const csrf = getFanCsrf();
                if (!csrf) {
                    danmakuBlockStatus.text = "无法获取 CSRF，请先登录";
                    showPromptText(danmakuBlockStatus.text);
                    return null;
                }
                return csrf;
            };

            const danmakuBlockLoad = async () => {
                if (danmakuBlockStatus.loading) {
                    return;
                }

                danmakuBlockStatus.loading = true;
                danmakuBlockStatus.text = "";

                const result = await fetchDanmakuBlockRules();

                danmakuBlockStatus.loading = false;

                if (!result.ok) {
                    danmakuBlockStatus.text = result.message;
                    return;
                }

                setDanmakuBlockRules(result.rules);
                danmakuEditingRule.value = null;
                danmakuBlockStatus.text = "";
            };

            const ensureDanmakuRules = () => {
                if (!danmakuBlockStatus.loaded && !danmakuBlockStatus.loading) danmakuBlockLoad();
            };

            const danmakuRuleAdd = async () => {
                if (danmakuBlockStatus.loading) {
                    return;
                }

                const type = Number(danmakuAddType.value) === 1 ? 1 : 0;
                const filter = normalizeDanmakuBlockFilter(danmakuAddText.value, type);
                const editing = danmakuEditingRule.value;

                if (!filter) {
                    danmakuBlockStatus.text = "请输入屏蔽词或正则";
                    return;
                }

                if (
                    editing &&
                    normalizeDanmakuDedupeKey(editing.filter, editing.type) ===
                        normalizeDanmakuDedupeKey(filter, type)
                ) {
                    danmakuEditingRule.value = null;
                    danmakuAddText.value = "";
                    danmakuBlockStatus.text = "内容没有变化";
                    return;
                }

                danmakuBlockStatus.loading = true;
                danmakuBlockStatus.text = "正在检查已有屏蔽词…";

                const current = await fetchDanmakuBlockRules();

                danmakuBlockStatus.loading = false;

                if (!current.ok) {
                    danmakuBlockStatus.text = current.message;
                    return;
                }

                setDanmakuBlockRules(current.rules);

                const dedupeKey = normalizeDanmakuDedupeKey(filter, type);
                const editingKey = editing
                    ? normalizeDanmakuDedupeKey(editing.filter, editing.type)
                    : "";

                const duplicate = danmakuBlockRules.some(
                    (rule) =>
                        normalizeDanmakuDedupeKey(rule.filter, rule.type) === dedupeKey &&
                        (!editing || editingKey !== dedupeKey)
                );

                if (duplicate) {
                    danmakuBlockStatus.text = "这条规则已经存在（未重复添加）";
                    return;
                }

                const csrf = getDanmakuBlockCsrf();
                if (!csrf) {
                    return;
                }

                danmakuBlockStatus.loading = true;
                danmakuBlockStatus.text = editing ? "正在保存修改…" : "正在添加…";

                const result = await addDanmakuBlockRule(filter, csrf, type);

                if (!result.ok) {
                    danmakuBlockStatus.loading = false;
                    danmakuBlockStatus.text = result.message || "添加失败";
                    return;
                }

                let removedOld = true;

                if (editing && editing.id) {
                    removedOld = await deleteDanmakuBlockRules([editing.id], csrf);
                }

                danmakuBlockStatus.loading = false;

                if (editing) {
                    const index = danmakuBlockRules.findIndex(
                        (rule) => rule.type === editing.type && rule.filter === editing.filter
                    );
                    if (index >= 0) {
                        danmakuBlockRules.splice(index, 1);
                    }
                    danmakuEditingRule.value = null;
                }

                danmakuBlockRules.push({ type, filter, id: result.id || 0 });
                danmakuAddText.value = "";

                if (editing) {
                    danmakuBlockStatus.text = removedOld
                        ? "已保存修改"
                        : "已添加新规则，但旧规则删除失败";
                } else {
                    danmakuBlockStatus.text = `已添加${type === 1 ? "正则" : "关键词"}：${filter}`;
                }
            };

            const danmakuRuleEdit = (rule) => {
                danmakuEditingRule.value = {
                    type: Number(rule.type),
                    filter: rule.filter,
                    id: rule.id,
                };
                danmakuAddType.value = Number(rule.type);
                danmakuAddText.value = rule.filter;
                danmakuBlockStatus.text = "正在编辑，修改后点保存";
            };

            const danmakuRuleEditCancel = () => {
                danmakuEditingRule.value = null;
                danmakuAddText.value = "";
                danmakuBlockStatus.text = "";
            };

            const danmakuRuleDelete = async (rule) => {
                if (danmakuBlockStatus.loading) {
                    return;
                }

                const label = Number(rule.type) === 1 ? "正则" : "关键词";
                if (!confirm(`确定删除这条${label}吗？\n${rule.filter}`)) {
                    return;
                }

                const csrf = getDanmakuBlockCsrf();
                if (!csrf) {
                    return;
                }

                danmakuBlockStatus.loading = true;
                danmakuBlockStatus.text = "正在删除…";

                let ok = true;
                if (rule.id) {
                    ok = await deleteDanmakuBlockRules([rule.id], csrf);
                }

                danmakuBlockStatus.loading = false;

                if (!ok) {
                    danmakuBlockStatus.text = "删除失败，请稍后重试";
                    return;
                }

                const index = danmakuBlockRules.findIndex(
                    (item) => item.type === Number(rule.type) && item.filter === rule.filter
                );
                if (index >= 0) {
                    danmakuBlockRules.splice(index, 1);
                }

                if (
                    danmakuEditingRule.value &&
                    danmakuEditingRule.value.type === Number(rule.type) &&
                    danmakuEditingRule.value.filter === rule.filter
                ) {
                    danmakuEditingRule.value = null;
                }

                danmakuBlockStatus.text = `已删除${label}：${rule.filter}`;
            };

            const danmakuBlockClear = async (type) => {
                if (danmakuBlockStatus.loading) {
                    return;
                }

                const targetType = Number(type) === 1 ? 1 : 0;
                const label = targetType === 1 ? "正则" : "关键词";

                const targets = danmakuBlockRules.filter((rule) => rule.type === targetType && rule.id);
                if (!targets.length) {
                    danmakuBlockStatus.text = `没有可清空的${label}屏蔽词`;
                    return;
                }

                if (!confirm(`确定清空账号里全部${label}屏蔽词吗？此操作不可撤销。`)) {
                    return;
                }

                const csrf = getDanmakuBlockCsrf();
                if (!csrf) {
                    return;
                }

                danmakuBlockStatus.loading = true;
                danmakuBlockStatus.text = `正在清空${label}…`;

                const ok = await deleteDanmakuBlockRules(
                    targets.map((rule) => rule.id),
                    csrf
                );

                danmakuBlockStatus.loading = false;

                if (!ok) {
                    danmakuBlockStatus.text = `清空${label}失败，请稍后重试`;
                    return;
                }

                for (let i = danmakuBlockRules.length - 1; i >= 0; i--) {
                    if (danmakuBlockRules[i].type === targetType) {
                        danmakuBlockRules.splice(i, 1);
                    }
                }

                if (danmakuEditingRule.value && danmakuEditingRule.value.type === targetType) {
                    danmakuEditingRule.value = null;
                }

                danmakuBlockStatus.text = `已清空 ${targets.length} 条${label}`;
            };

            const danmakuTemplateLoad = (targetStatus) => {
                const status = targetStatus || danmakuTemplateStatus;
                const group = DANMAKU_TEMPLATE_GROUPS.find((item) => item.id === danmakuTemplateId.value);

                if (!group) {
                    danmakuTemplateText.value = "";
                    status.text = "请选择模板分类";
                    return;
                }

                danmakuTemplateText.value = group.patterns.join("\n");
                status.text = "";
            };

            const danmakuTemplateImport = async (all, targetStatus) => {
                if (danmakuTemplateBusy.value) {
                    return;
                }

                const status = targetStatus || danmakuTemplateStatus;
                const rawPatterns = all
                    ? DANMAKU_TEMPLATE_GROUPS.flatMap((group) => group.patterns)
                    : String(danmakuTemplateText.value || "").split(/\r?\n/);

                const patterns = [];
                let invalid = 0;

                for (const raw of rawPatterns) {
                    const pattern = normalizeDanmakuBlockFilter(raw);
                    if (!pattern) {
                        continue;
                    }

                    try {
                        const match = /^\/(.+)\/([img]{0,3})$/.exec(pattern);
                        if (match) {
                            new RegExp(match[1], match[2]);
                        } else {
                            new RegExp(pattern);
                        }
                    } catch (error) {
                        invalid++;
                        continue;
                    }

                    if (!patterns.includes(pattern)) {
                        patterns.push(pattern);
                    }
                }

                if (!patterns.length) {
                    status.text = "文本框里没有可导入的正则";
                    return;
                }

                if (isDanmakuVideoPage()) {
                    danmakuTemplateBusy.value = true;
                    try {
                        const words = patterns.map((pattern) => canonicalDanmakuFilter(pattern, 1));
                        const result = await addDanmakuWords(words, (done, total, phase) => {
                            status.text = phase || `正在导入模板 ${done}/${total}`;
                        });
                        status.text = result.message + (invalid ? `，跳过 ${invalid} 条无效正则` : "");
                        if (result.rules) setDanmakuBlockRules(result.rules);
                    } catch (error) {
                        status.text = "模板导入失败：" + error.message;
                    } finally {
                        danmakuTemplateBusy.value = false;
                    }
                    return;
                }

                if (danmakuImportActive) {
                    status.text = "已有导入任务，请稍后再试";
                    return;
                }
                danmakuTemplateBusy.value = true;
                danmakuImportActive = true;
                try {
                    const items = new Map();
                    for (const word of patterns) {
                        const key = normalizeDanmakuDedupeKey(word, DM_BLOCK_TYPE_REGEX);
                        items.set(key, { word, key, type: DM_BLOCK_TYPE_REGEX });
                    }
                    const sync = await syncDanmakuAccount(items, (text) => { status.text = text; });
                    if (sync.rules) setDanmakuBlockRules(sync.rules);
                    status.text = danmakuSyncSummary(sync, items.size) +
                        (invalid ? `，跳过 ${invalid} 条无效正则` : "");
                } catch (error) {
                    status.text = "模板同步中断：" + error.message;
                } finally {
                    danmakuImportActive = false;
                    danmakuTemplateBusy.value = false;
                }
            };

            const commentEmojiList = reactive([]);
            const commentEmojiSearch = ref("");
            const commentEmojiStatus = reactive({ loading: false, text: "" });

            const filteredCommentEmojis = computed(() => {
                const keyword = commentEmojiSearch.value.trim().toLowerCase();
                if (!keyword) {
                    return commentEmojiList;
                }

                return commentEmojiList.filter((emoji) => emoji.text.toLowerCase().includes(keyword));
            });

            const commentEmojiSelectedCount = computed(() => {
                if (!Array.isArray(menuUiSettings.commentBlockEmoji_Array)) {
                    return commentEmojiList.length;
                }

                const selected = new Set(menuUiSettings.commentBlockEmoji_Array);
                return commentEmojiList.filter((emoji) => selected.has(emoji.text)).length;
            });

            const isCommentEmojiSelected = (text) => {
                const selected = menuUiSettings.commentBlockEmoji_Array;
                return !Array.isArray(selected) || selected.includes(text);
            };

            const toggleCommentEmoji = (text) => {
                const all = commentEmojiList.map((emoji) => emoji.text);
                let selected = Array.isArray(menuUiSettings.commentBlockEmoji_Array)
                    ? menuUiSettings.commentBlockEmoji_Array.slice()
                    : all;

                if (selected.includes(text)) {
                    selected = selected.filter((item) => item !== text);
                } else {
                    selected.push(text);
                }

                menuUiSettings.commentBlockEmoji_Array = selected;
            };

            const selectAllCommentEmojis = () => {
                menuUiSettings.commentBlockEmoji_Array = null;
            };

            const clearAllCommentEmojis = () => {
                menuUiSettings.commentBlockEmoji_Array = [];
            };

            const loadCommentEmojiList = async () => {
                if (commentEmojiStatus.loading || commentEmojiList.length > 0) {
                    return;
                }

                commentEmojiStatus.loading = true;
                commentEmojiStatus.text = "正在加载黄豆表情…";

                const response = await biliApiRequest("GET", COMMENT_EMOJI_PACKAGE_URL);
                const packages =
                    response && response.code === 0 && response.data && Array.isArray(response.data.packages)
                        ? response.data.packages
                        : [];
                const pack = packages.find((item) => Number(item.id) === 1) || packages[0];
                const emotes = pack && Array.isArray(pack.emote) ? pack.emote : [];
                const list = [];

                for (const emote of emotes) {
                    const text = String(emote.text || "").trim();
                    if (!text || list.some((item) => item.text === text)) {
                        continue;
                    }
                    list.push({ text, url: String(emote.url || "") });
                }

                if (list.length > 0) {
                    commentEmojiList.splice(0, commentEmojiList.length, ...list);
                    commentEmojiStatus.text = `已加载 ${list.length} 个黄豆表情`;
                } else {
                    commentEmojiList.splice(
                        0,
                        commentEmojiList.length,
                        ...COMMENT_EMOJI_TOKENS.map((text) => ({ text, url: "" }))
                    );
                    commentEmojiStatus.text = "接口加载失败，使用内置表情列表";
                }

                commentEmojiStatus.loading = false;
            };

            loadSettings();
            loadCommentEmojiList();

            return {
                menuUiSettings,
                tempInputValue,
                saveButton,
                closeButton,
                levelOptions,
                toggleCommentLevel,
                commentWordInput,
                commentWordList,
                addCommentWord,
                removeCommentWord,
                fanStatus,
                fanInit,
                fanCheckManual,
                fanClearWhitelist,
                fanSetCsrf,
                refreshFanCsrf,
                danmakuInput,
                danmakuStatus,
                danmakuImportText,
                danmakuImportFile,
                danmakuClear,
                danmakuBlockStatus,
                danmakuBlockRules,
                danmakuBlockSearch,
                filteredDanmakuBlockRules,
                formatDanmakuRule,
                danmakuAddType,
                danmakuAddText,
                danmakuTemplateId,
                danmakuTemplateText,
                danmakuTemplateGroups: DANMAKU_TEMPLATE_GROUPS,
                danmakuEditingRule,
                danmakuBlockLoad,
                danmakuBlockClear,
                danmakuRuleAdd,
                danmakuRuleEdit,
                danmakuRuleEditCancel,
                danmakuRuleDelete,
                danmakuTemplateLoad,
                danmakuTemplateImport,
                danmakuTemplateStatus,
                danmakuTemplateBusy,
                ensureDanmakuRules,
                danmakuList,
                revealDanmakuResults,
                danmakuBlockKeywordCount,
                danmakuBlockRegexCount,
                danmakuTemplatePatternCount,
                danmakuManagerSummary,
                commentEmojiList,
                commentEmojiSearch,
                commentEmojiStatus,
                filteredCommentEmojis,
                commentEmojiSelectedCount,
                isCommentEmojiSelected,
                toggleCommentEmoji,
                selectAllCommentEmojis,
                clearAllCommentEmojis,
            };
        },
    }).mount("#blockedMenuUi");

    const panelElement = document.getElementById("blockedMenuUi");
    if (panelElement) {
        applySavedPanelPosition(panelElement);
        setupPanelDrag(panelElement);
    }
}

if (window.top === window.self) {
    GM_registerMenuCommand("BiliCleaner 设置", blockedMenuUi);
    GM_registerMenuCommand("屏蔽选中的评论文字", blockCurrentCommentSelection);
}

// --------------------面板位置与拖拽--------------------

const PANEL_POSITION_KEY = "GM_bcvPanelPosition";

function clampPanelPosition(panel) {
    const maxLeft = Math.max(0, document.documentElement.clientWidth - panel.offsetWidth);
    const maxTop = Math.max(0, document.documentElement.clientHeight - panel.offsetHeight);

    const left = parseFloat(panel.style.left);
    const top = parseFloat(panel.style.top);

    if (Number.isFinite(left)) {
        panel.style.left = Math.min(Math.max(0, left), maxLeft) + "px";
    }
    if (Number.isFinite(top)) {
        panel.style.top = Math.min(Math.max(0, top), maxTop) + "px";
    }
}

function applySavedPanelPosition(panel) {
    let saved = null;

    try {
        saved = GM_getValue(PANEL_POSITION_KEY, null);
    } catch (error) {
        return;
    }

    if (!saved || typeof saved.left !== "number" || typeof saved.top !== "number") {
        return;
    }

    panel.style.right = "auto";
    panel.style.bottom = "auto";
    panel.style.left = saved.left + "px";
    panel.style.top = saved.top + "px";

    clampPanelPosition(panel);
}

function savePanelPosition(panel) {
    const rect = panel.getBoundingClientRect();

    try {
        GM_setValue(PANEL_POSITION_KEY, {
            left: Math.round(rect.left),
            top: Math.round(rect.top),
        });
    } catch (error) {
        // 忽略存储失败
    }
}

function setupPanelDrag(panel) {
    const header = panel.querySelector(".bcv-header");
    if (!header) {
        return;
    }

    let dragState = null;

    const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

    header.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || (event.target.closest && event.target.closest("button"))) {
            return;
        }

        const rect = panel.getBoundingClientRect();

        panel.style.left = rect.left + "px";
        panel.style.top = rect.top + "px";
        panel.style.right = "auto";
        panel.style.bottom = "auto";

        dragState = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            startLeft: rect.left,
            startTop: rect.top,
            moved: false,
        };

        panel.classList.add("bcv-dragging");

        try {
            if (header.setPointerCapture) {
                header.setPointerCapture(event.pointerId);
            }
        } catch (error) {
            // 忽略指针捕获失败
        }

        event.preventDefault();
    });

    header.addEventListener("pointermove", (event) => {
        if (!dragState || event.pointerId !== dragState.pointerId) {
            return;
        }

        const dx = event.clientX - dragState.startX;
        const dy = event.clientY - dragState.startY;

        if (Math.abs(dx) + Math.abs(dy) > 3) {
            dragState.moved = true;
        }

        const maxLeft = Math.max(0, document.documentElement.clientWidth - panel.offsetWidth);
        const maxTop = Math.max(0, document.documentElement.clientHeight - panel.offsetHeight);

        panel.style.left = clamp(dragState.startLeft + dx, 0, maxLeft) + "px";
        panel.style.top = clamp(dragState.startTop + dy, 0, maxTop) + "px";
    });

    const endDrag = (event) => {
        if (!dragState || event.pointerId !== dragState.pointerId) {
            return;
        }

        const moved = dragState.moved;
        dragState = null;

        panel.classList.remove("bcv-dragging");

        try {
            if (header.hasPointerCapture && header.hasPointerCapture(event.pointerId)) {
                header.releasePointerCapture(event.pointerId);
            }
        } catch (error) {
            // 忽略释放失败
        }

        if (moved) {
            savePanelPosition(panel);
        }
    };

    header.addEventListener("pointerup", endDrag);
    header.addEventListener("pointercancel", endDrag);
}

window.addEventListener("resize", () => {
    const panel = document.getElementById("blockedMenuUi");
    if (panel && panel.style.left) {
        clampPanelPosition(panel);
    }
});

// --------------------屏蔽逻辑--------------------

const videoInfoDict = {};

// 记录已做过右键屏蔽/白名单操作的提示
let pageToastTimer = null;
function showPageToast(text) {
    let toast = document.querySelector(".bcvPageToast");
    if (!toast) {
        toast = document.createElement("div");
        toast.className = "bcvPageToast";
        document.body.appendChild(toast);
    }

    toast.textContent = text;

    if (pageToastTimer) {
        clearTimeout(pageToastTimer);
    }

    pageToastTimer = setTimeout(() => {
        if (toast && toast.parentNode) {
            toast.parentNode.removeChild(toast);
        }
    }, 2200);
}

// 获取视频元素
function getVideoElements() {
    let videoElements = document.querySelectorAll(
        "div.bili-video-card, div.video-page-card-small, li.bili-rank-list-video__item, div.video-card, li.rank-item, div.video-card-reco, div.video-card-common, div.rank-wrap"
    );

    videoElements = Array.from(videoElements).filter((element) => element.querySelector("a"));

    if (document.querySelector("div.recommend-container__2-line") == null) {
        videoElements = Array.from(videoElements).filter(
            (element) => element.classList.value !== "bili-video-card is-rcmd"
        );
    }

    return videoElements;
}

// 屏蔽后要隐藏的宿主元素：
// - 搜索结果页：隐藏卡片父级，避免留下占位
// - 首页信息流：隐藏 feed 卡片外层，让后续视频顶上来
// - 其它页面：隐藏卡片本身
function getBlockedHost(element) {
    if (window.location.href.startsWith("https://search.bilibili.com/")) {
        const parent = element.parentElement;
        if (parent && parent.querySelectorAll(".bili-video-card").length <= 1) {
            return parent;
        }
        return element;
    }

    const feedCard = element.closest("div.feed-card, div.bili-feed-card");
    if (feedCard && feedCard.querySelectorAll(".bili-video-card").length <= 1) {
        return feedCard;
    }

    return element;
}

function hideBlockedElement(element) {
    const host = getBlockedHost(element);
    host.classList.add("bcvBlockedElement");
    element.classList.add("bcvBlockedElement");
}

function showBlockedElement(element) {
    const host = getBlockedHost(element);
    host.classList.remove("bcvBlockedElement");
    element.classList.remove("bcvBlockedElement");
}

function markBlocked(videoBv) {
    if (videoInfoDict[videoBv]) {
        videoInfoDict[videoBv].blockedTarget = true;
    }
}

// Av号转Bv号（兼容 bv2av）
function av2bv(aid) {
    const XOR_CODE = 23442827791579n;
    const MASK_CODE = 2251799813685247n;
    const MAX_AID = 1n << 51n;
    const BASE = 58n;
    const data = "FcwAPNKTMug3GV5Lj7EJnHpWsx4tb8haYeviqBz6rkCy12mUSDQX9RdoZf";
    const bytes = ["B", "V", "1", "0", "0", "0", "0", "0", "0", "0", "0", "0"];
    let bvIndex = bytes.length - 1;
    let tmp = (MAX_AID | BigInt(aid)) ^ XOR_CODE;
    while (tmp > 0) {
        bytes[bvIndex] = data[Number(tmp % BigInt(BASE))];
        tmp = tmp / BASE;
        bvIndex -= 1;
    }
    [bytes[3], bytes[9]] = [bytes[9], bytes[3]];
    [bytes[4], bytes[7]] = [bytes[7], bytes[4]];
    return bytes.join("");
}

// 获取视频 Bv 号和标题
function getBvAndTitle(videoElement) {
    const videoLinkElements = videoElement.querySelectorAll("a");
    let videoBv;

    for (let videoLinkElement of videoLinkElements) {
        if (videoBv) {
            continue;
        }

        if (videoLinkElement.className == "other-link") {
            continue;
        }

        const videoAvTemp = videoLinkElement.href.match(/\/(av)(\d+)/);
        if (videoAvTemp) {
            videoBv = av2bv(videoAvTemp[2]);
        }

        const videoBvTemp = videoLinkElement.href.match(/\/(BV\w+)/);
        if (videoBvTemp) {
            videoBv = videoBvTemp[1];
        }

        if (!videoBv) {
            continue;
        }

        if (!videoInfoDict[videoBv]) {
            videoInfoDict[videoBv] = {};
        }

        videoInfoDict[videoBv].videoLink = videoLinkElement.href;
    }

    if (!videoBv) {
        return false;
    }

    const titleElement = videoElement.querySelector("[title]:not(span)");
    videoInfoDict[videoBv].videoTitle = titleElement ? titleElement.title : "";

    return videoBv;
}

// 获取视频 UP 名称和 UID
function getNameAndUid(videoElement, videoBv) {
    if (videoInfoDict[videoBv].videoUpName && videoInfoDict[videoBv].videoUpUid) {
        return;
    }

    const videoLinkElements = videoElement.querySelectorAll("a");

    for (let videoLinkElement of videoLinkElements) {
        const uidLink = videoLinkElement.href.match(/space\.bilibili\.com\/(\d+)/);
        if (uidLink) {
            videoInfoDict[videoBv].videoUpUid = uidLink[1];

            const nameSpan = videoLinkElement.querySelector("span");
            videoInfoDict[videoBv].videoUpName = nameSpan ? nameSpan.innerText.trim() : "";
        }
    }
}

// 获取视频分区（顺带补全 UP 名称和 UID）
function getVideoApiInfo(videoBv) {
    if (!videoInfoDict[videoBv] || videoInfoDict[videoBv].videoPartitions) {
        return;
    }

    const currentTime = new Date();
    if (
        videoInfoDict[videoBv].lastVideoInfoApiRequestTime &&
        currentTime - videoInfoDict[videoBv].lastVideoInfoApiRequestTime < 3000
    ) {
        return;
    }
    videoInfoDict[videoBv].lastVideoInfoApiRequestTime = currentTime;

    fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${videoBv}`)
        .then((response) => response.json())
        .then((videoApiInfoJson) => {
            if (!videoApiInfoJson || !videoApiInfoJson.data) {
                return;
            }

            const data = videoApiInfoJson.data;
            videoInfoDict[videoBv].videoPartitions = data.tname;

            // 网页上已经拿到 UP 名称/UID 时以网页为准，接口只做补全
            if (data.owner) {
                if (!videoInfoDict[videoBv].videoUpName) {
                    videoInfoDict[videoBv].videoUpName = data.owner.name;
                }
                if (!videoInfoDict[videoBv].videoUpUid) {
                    videoInfoDict[videoBv].videoUpUid = data.owner.mid;
                }
            }

            FuckYouBilibiliRecommendationSystem();
        })
        .catch(() => {});
}

// 获取视频标签
function getVideoApiTags(videoBv) {
    if (!videoInfoDict[videoBv] || videoInfoDict[videoBv].videoTags) {
        return;
    }

    const currentTime = new Date();
    if (
        videoInfoDict[videoBv].lastVideoTagApiRequestTime &&
        currentTime - videoInfoDict[videoBv].lastVideoTagApiRequestTime < 3000
    ) {
        return;
    }
    videoInfoDict[videoBv].lastVideoTagApiRequestTime = currentTime;

    fetch(`https://api.bilibili.com/x/web-interface/view/detail/tag?bvid=${videoBv}`)
        .then((response) => response.json())
        .then((videoApiTagsJson) => {
            if (!Array.isArray(videoApiTagsJson.data)) {
                return;
            }

            videoInfoDict[videoBv].videoTags = videoApiTagsJson.data.map((tagsArray) => tagsArray.tag_name);

            FuckYouBilibiliRecommendationSystem();
        })
        .catch(() => {});
}

// 按标题
function handleBlockedTitle(videoBv) {
    const title = videoInfoDict[videoBv].videoTitle;
    if (!title) {
        return;
    }

    const hit = blockedParameter.blockedTitle_Array.find((item) => {
        if (blockedParameter.blockedTitle_UseRegular) {
            try {
                return new RegExp(item).test(title);
            } catch (error) {
                return false;
            }
        }
        return item === title;
    });

    if (hit) {
        markBlocked(videoBv);
    }
}

// 按 UP 名称或 UID
function handleBlockedNameOrUid(videoBv) {
    const info = videoInfoDict[videoBv];
    if (!info.videoUpUid) {
        return;
    }

    const hit = blockedParameter.blockedNameOrUid_Array.find((item) => {
        if (blockedParameter.blockedNameOrUid_UseRegular) {
            try {
                if (new RegExp(item).test(info.videoUpName || "")) {
                    return true;
                }
            } catch (error) {
                // 正则写错时退回精确匹配
            }
        } else if (item === info.videoUpName) {
            return true;
        }

        return item == info.videoUpUid;
    });

    if (hit) {
        markBlocked(videoBv);
    }
}

// 按视频分区
function handleBlockedVideoPartitions(videoBv) {
    const partition = videoInfoDict[videoBv].videoPartitions;
    if (!partition) {
        return;
    }

    const hit = blockedParameter.blockedVideoPartitions_Array.find((item) => {
        if (blockedParameter.blockedVideoPartitions_UseRegular) {
            try {
                return new RegExp(item).test(partition);
            } catch (error) {
                return false;
            }
        }
        return item === partition;
    });

    if (hit) {
        markBlocked(videoBv);
    }
}

// 按标签
function handleBlockedTag(videoBv) {
    const tags = videoInfoDict[videoBv].videoTags;
    if (!tags) {
        return;
    }

    const hit = blockedParameter.blockedTag_Array.find((item) => {
        if (blockedParameter.blockedTag_UseRegular) {
            return tags.some((tag) => {
                try {
                    return new RegExp(item).test(tag);
                } catch (error) {
                    return false;
                }
            });
        }
        return tags.includes(item);
    });

    if (hit) {
        markBlocked(videoBv);
    }
}

// 按双重标签
function handleDoubleBlockedTag(videoBv) {
    const tags = videoInfoDict[videoBv].videoTags;
    if (!tags) {
        return;
    }

    const hit = blockedParameter.doubleBlockedTag_Array.find((doubleTag) => {
        const parts = doubleTag.split("|");
        if (parts.length !== 2) {
            return false;
        }

        if (blockedParameter.doubleBlockedTag_UseRegular) {
            try {
                const regEx0 = new RegExp(parts[0]);
                const regEx1 = new RegExp(parts[1]);
                return tags.some((tag) => regEx0.test(tag)) && tags.some((tag) => regEx1.test(tag));
            } catch (error) {
                return false;
            }
        }

        return tags.includes(parts[0]) && tags.includes(parts[1]);
    });

    if (hit) {
        markBlocked(videoBv);
    }
}

// 白名单
function handleWhitelistNameOrUid(videoBv) {
    const info = videoInfoDict[videoBv];
    if (!info.videoUpUid) {
        return;
    }

    const hit = blockedParameter.whitelistNameOrUid_Array.find(
        (item) => item == info.videoUpName || item == info.videoUpUid
    );

    if (hit) {
        info.whiteListTargets = true;
    }
}

// 当前网址是否属于不屏蔽页面
function determineURL(urlRules, currentUrl) {
    return urlRules.some((urlRule) => urlRule.test(currentUrl));
}

// 隐藏非视频元素
function hideNonVideoElements() {
    if (window.location.href.startsWith("https://www.bilibili.com/")) {
        document
            .querySelectorAll(
                `
            div.floor-single-card,
            div.feed-card:has(a[href^="//cm.bilibili.com/"]),
            div.bili-feed-card:has(a[href^="//cm.bilibili.com/"]),
            div.bili-feed-card:has(a[href^="https://live.bilibili.com/"])
            `
            )
            .forEach((el) => el.classList.add("hideAD"));
    }

    if (window.location.href.startsWith("https://search.bilibili.com/all")) {
        document
            .querySelectorAll(
                `
            div.bili-video-card:has(a[href^="https://www.bilibili.com/cheese/"]),
            div.bili-video-card:has(a[href^="//cm.bilibili.com/"]),
            div.bili-video-card:has(a[href^="//live.bilibili.com/"])
            `
            )
            .forEach((el) => el.parentNode.classList.add("hideAD"));
    }

    if (window.location.href.startsWith("https://www.bilibili.com/video/")) {
        document
            .querySelectorAll(
                `
            div#slide_ad,
            .ad-report,
            div.video-page-game-card-small,
            div.video-page-special-card-small,
            div.video-page-operator-card-small,
            div.pop-live-small-mode,
            div.activity-m-v1,
            div.video-card-ad-small
            `
            )
            .forEach((el) => el.classList.add("hideAD"));
    }
}

// 屏蔽后直接隐藏卡片；白名单命中时恢复显示
function blockedOrUnblocked(videoElement, videoBv) {
    const info = videoInfoDict[videoBv];
    if (!info) {
        return;
    }

    const host = getBlockedHost(videoElement);
    const hidden =
        host.classList.contains("bcvBlockedElement") ||
        videoElement.classList.contains("bcvBlockedElement");

    // 卡片被复用到别的视频时，清掉残留的隐藏状态
    if (!info.blockedTarget && hidden) {
        showBlockedElement(videoElement);
        return;
    }

    // 白名单命中：恢复显示
    if (info.whiteListTargets && info.blockedTarget && hidden) {
        showBlockedElement(videoElement);
        return;
    }

    // 不在白名单且已命中屏蔽：隐藏，让后续视频顶上来
    if (!info.whiteListTargets && info.blockedTarget && !hidden) {
        hideBlockedElement(videoElement);
    }
}

// --------------------主流程--------------------

function FuckYouBilibiliRecommendationSystem() {
    decorateDanmakuMenu();

    if (blockedParameter.hideNonVideoElements_Switch) {
        hideNonVideoElements();
    }

    if (determineURL(noBlockedVideoUrls, window.location.href)) {
        return;
    }

    const videoElements = getVideoElements();

    for (const videoElement of videoElements) {
        const videoBv = getBvAndTitle(videoElement);
        if (!videoBv) {
            continue;
        }

        getNameAndUid(videoElement, videoBv);

        if (blockedParameter.blockedTitle_Switch && blockedParameter.blockedTitle_Array.length > 0) {
            handleBlockedTitle(videoBv);
        }

        if (blockedParameter.blockedNameOrUid_Switch && blockedParameter.blockedNameOrUid_Array.length > 0) {
            handleBlockedNameOrUid(videoBv);
        }

        if (
            blockedParameter.blockedVideoPartitions_Switch &&
            blockedParameter.blockedVideoPartitions_Array.length > 0
        ) {
            getVideoApiInfo(videoBv);
            handleBlockedVideoPartitions(videoBv);
        }

        if (
            (blockedParameter.blockedTag_Switch && blockedParameter.blockedTag_Array.length > 0) ||
            (blockedParameter.doubleBlockedTag_Switch && blockedParameter.doubleBlockedTag_Array.length > 0)
        ) {
            getVideoApiTags(videoBv);
            handleBlockedTag(videoBv);
            handleDoubleBlockedTag(videoBv);
        }

        if (blockedParameter.whitelistNameOrUid_Switch && blockedParameter.whitelistNameOrUid_Array.length > 0) {
            handleWhitelistNameOrUid(videoBv);
        }

        blockedOrUnblocked(videoElement, videoBv);
    }
}

// --------------------右键菜单（UP 主）--------------------

let contextMenuElement = null;
let contextMenuListeners = null;

function closeContextMenu() {
    if (contextMenuElement) {
        contextMenuElement.remove();
        contextMenuElement = null;
    }

    if (contextMenuListeners) {
        document.removeEventListener("click", contextMenuListeners.click, true);
        document.removeEventListener("contextmenu", contextMenuListeners.context, true);
        document.removeEventListener("keydown", contextMenuListeners.key, true);
        window.removeEventListener("scroll", contextMenuListeners.scroll, true);
        contextMenuListeners = null;
    }
}

function showActionContextMenu(x, y, titleText, actions) {
    closeContextMenu();

    const menu = document.createElement("div");
    menu.className = "bcvContextMenu";

    const title = document.createElement("div");
    title.className = "bcv-context-title";
    title.textContent = titleText;
    menu.appendChild(title);

    for (const item of actions) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.action = item.id;
        button.textContent = item.label;
        button.addEventListener("click", (event) => {
            event.stopPropagation();
            try {
                item.onSelect();
            } finally {
                closeContextMenu();
            }
        });
        menu.appendChild(button);
    }

    document.body.appendChild(menu);

    const rect = menu.getBoundingClientRect();
    const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
    const top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
    menu.style.left = left + "px";
    menu.style.top = top + "px";

    contextMenuElement = menu;

    const onClick = (event) => {
        if (menu.contains(event.target)) {
            return;
        }
        closeContextMenu();
    };
    const onContext = (event) => {
        if (menu.contains(event.target)) {
            return;
        }
        closeContextMenu();
    };
    const onKey = (event) => {
        if (event.key === "Escape") {
            closeContextMenu();
        }
    };

    contextMenuListeners = {
        click: onClick,
        context: onContext,
        key: onKey,
        scroll: closeContextMenu,
    };

    document.addEventListener("click", onClick, true);
    document.addEventListener("contextmenu", onContext, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", closeContextMenu, true);
}

// 右键仅处理同一条评论正文中的选区。沿开放的 Shadow DOM 向上查找。
const COMMENT_BODY_SELECTOR = "bili-rich-text, .reply-content, .sub-reply-content, .text-con, .comment-list .con > .text";
const COMMENT_ROW_SELECTOR = "bili-comment-reply-renderer, bili-comment-renderer, bili-comment-thread-renderer, .sub-reply-item, .reply-item, .comment-list .reply-wrap, .comment-list .list-item";
let syncCommentPanel = null;

function commentAncestor(node, selector) {
    while (node) {
        if (node.matches?.(selector)) return node;
        node = node.parentNode || node.host;
    }
    return null;
}

function commentRow(body) {
    const row = commentAncestor(body, COMMENT_ROW_SELECTOR);
    // 主评论被屏蔽时，与接口过滤一致，隐藏整楼。
    return row?.matches("bili-comment-renderer")
        ? commentAncestor(row, "bili-comment-thread-renderer") || row
        : row;
}

// Edge 在多层 Shadow DOM 中拖选时，文档级 isCollapsed 可能为 true。
// 只检查实际文本范围，且两个端点必须属于同一条评论正文。
function commentSelectionRange(selection, roots) {
    if (roots.length && typeof selection.getComposedRanges === "function") {
        try {
            const spans = selection.getComposedRanges({ shadowRoots: roots });
            if (spans.length === 1) {
                const span = spans[0];
                const range = document.createRange();
                range.setStart(span.startContainer, span.startOffset);
                range.setEnd(span.endContainer, span.endOffset);
                if (!range.collapsed && range.toString().trim()) return range;
            }
        } catch {
            // 兼容仅提供旧版 ShadowRoot.getSelection 的浏览器。
        }
    }
    for (const root of roots) {
        const local = root.getSelection?.();
        if (local?.rangeCount === 1) {
            const range = local.getRangeAt(0);
            if (!range.collapsed && range.toString().trim()) return range;
        }
    }
    return selection.rangeCount === 1 ? selection.getRangeAt(0) : null;
}

function selectedCommentWord(event, preserveWhitespace = false) {
    const selection = window.getSelection();
    if (!selection) return "";
    const path = event?.composedPath() || [];
    const editable = (node) => node.isContentEditable || node.matches?.("input, textarea, [role=textbox]");
    if (path.some(editable)) return "";
    const roots = path.filter((node) => node instanceof ShadowRoot);
    if (!event) {
        // Tampermonkey 菜单没有鼠标事件路径，仅在调用命令时收集开放的组件根。
        const collect = (scope) => {
            for (const node of scope.querySelectorAll("*")) {
                if (node.shadowRoot) {
                    collect(node.shadowRoot);
                    roots.push(node.shadowRoot);
                }
            }
        };
        collect(document);
    }
    const range = commentSelectionRange(selection, roots);
    if (!range || range.collapsed) return "";
    const body = commentAncestor(range.startContainer, COMMENT_BODY_SELECTOR);
    if (!body || !commentRow(body) || commentAncestor(range.endContainer, COMMENT_BODY_SELECTOR) !== body) return "";
    for (const endpoint of [range.startContainer, range.endContainer]) {
        if (editable(endpoint.parentElement || endpoint) ||
            commentAncestor(endpoint, 'input, textarea, [role=textbox], [contenteditable=true]')) return "";
    }
    if (event) {
        const hit = Array.from(range.getClientRects()).some((rect) =>
            event.clientX >= rect.left - 2 && event.clientX <= rect.right + 2 &&
            event.clientY >= rect.top - 2 && event.clientY <= rect.bottom + 2);
        if (!hit || !path.includes(body)) return "";
    }
    const text = range.toString();
    return preserveWhitespace ? text : text.trim();
}

function blockCurrentCommentSelection() {
    const word = selectedCommentWord();
    if (!word) {
        showPageToast("请先选中同一条评论中的正文，再使用此命令");
        return;
    }
    closeContextMenu();
    addSelectedCommentWord(word);
}

// 仅在规则变动时检查已渲染的评论。后续请求仍由原接口过滤。
const hiddenCommentRows = new Map();
function refreshVisibleCommentFilter() {
    for (const [row, previous] of hiddenCommentRows) {
        if (row.style.getPropertyValue("display") === "none") {
            row.style.setProperty("display", previous.value, previous.priority);
        }
    }
    hiddenCommentRows.clear();
    const matches = createCommentKeywordMatcher();
    if (!matches) return;
    function scan(root) {
        for (const body of root.querySelectorAll(COMMENT_BODY_SELECTOR)) {
            const row = commentRow(body);
            if (!row || hiddenCommentRows.has(row)) continue;
            const content = body.shadowRoot?.querySelector("#contents, #content, #rich-text") || body.shadowRoot || body;
            // 忽略样式与脚本，避免把 Shadow DOM 中的 CSS 当作评论。
            let message = content.innerText;
            if (message == null) {
                message = Array.from(content.childNodes)
                    .filter((node) => !node.matches?.("style, script"))
                    .map((node) => node.innerText ?? node.textContent ?? "")
                    .join("");
            }
            if (!message || !matches(message)) continue;
            hiddenCommentRows.set(row, {
                value: row.style.getPropertyValue("display"),
                priority: row.style.getPropertyPriority("display"),
            });
            row.style.setProperty("display", "none", "important");
        }
        for (const element of root.querySelectorAll("*")) {
            if (element.shadowRoot && !element.matches("bili-rich-text")) scan(element.shadowRoot);
        }
    }
    scan(document);
}

function addSelectedCommentWord(word) {
    try {
        const words = readCommentWords();
        if (!words.includes(word)) {
            words.unshift(word);
            GM_setValue(COMMENT_WORDS_KEY, words);
        }
        commentWords = words;
        const saved = GM_getValue("GM_blockedParameter", null);
        if (!saved?.blockCommentKeywords_Switch) {
            GM_setValue("GM_blockedParameter", { ...(saved || blockedParameter), blockCommentKeywords_Switch: true });
        }
        blockedParameter.blockCommentKeywords_Switch = true;
    } catch (error) {
        showPageToast("词库或开关保存失败，请重试");
        return;
    }
    syncCommentPanel?.();
    refreshVisibleCommentFilter();
}

// Edge 的 Shift + 右键按下动作可能把选区缩短到鼠标位置。
// 保留原选区，同时让浏览器继续显示原生菜单。
window.addEventListener("mousedown", (event) => {
    if (event.button === 2 && event.shiftKey && selectedCommentWord(event)) {
        event.preventDefault();
    }
}, true);

window.addEventListener("contextmenu", (event) => {
    if (event.shiftKey || event.defaultPrevented) return;
    const text = selectedCommentWord(event, true);
    const word = text.trim();
    if (!word) return;
    event.preventDefault();
    event.stopPropagation();
    showActionContextMenu(event.clientX, event.clientY, word, [
        {
            id: "comment-copy",
            label: "复制",
            onSelect: () => copySelectedComment(text),
        },
        {
            id: "comment-keyword",
            label: blockedParameter.blockCommentKeywords_Switch ? "添加到评论屏蔽词" : "添加并开启评论关键词屏蔽",
            onSelect: () => addSelectedCommentWord(word),
        },
    ]);
}, true);

function showUpContextMenu(x, y, upName, upUid) {
    showActionContextMenu(x, y, upName || "UID " + upUid, [
        {
            id: "block",
            label: "屏蔽此 UP 主",
            onSelect: () => applyUpAction(upName, upUid, "block"),
        },
        {
            id: "whitelist",
            label: "加入白名单",
            onSelect: () => applyUpAction(upName, upUid, "whitelist"),
        },
    ]);
}

function applyUpAction(upName, upUid, action) {
    const name = (upName || "").trim();
    const uid = String(upUid);

    if (action === "block") {
        let value = name || uid;

        // 开启正则时把名称里的正则符号转义，避免误伤
        if (blockedParameter.blockedNameOrUid_UseRegular && name) {
            value = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        }

        if (!blockedParameter.blockedNameOrUid_Array.includes(value)) {
            blockedParameter.blockedNameOrUid_Array.push(value);
        }

        blockedParameter.blockedNameOrUid_Switch = true;
        GM_setValue("GM_blockedParameter", blockedParameter);
        window.dispatchEvent(new CustomEvent("bcv-settings-changed", { detail: { type: "block", value: value } }));
        FuckYouBilibiliRecommendationSystem();
        showPageToast("已屏蔽 UP：" + (name || uid));
    } else {
        const value = name || uid;

        if (!blockedParameter.whitelistNameOrUid_Array.includes(value)) {
            blockedParameter.whitelistNameOrUid_Array.push(value);
        }

        blockedParameter.whitelistNameOrUid_Switch = true;
        GM_setValue("GM_blockedParameter", blockedParameter);
        window.dispatchEvent(new CustomEvent("bcv-settings-changed", { detail: { type: "whitelist", value: value } }));
        FuckYouBilibiliRecommendationSystem();
        showPageToast("已加入白名单：" + (name || uid));
    }
}

document.addEventListener(
    "contextmenu",
    (event) => {
        const target = event.target;
        if (!target || !target.closest) {
            return;
        }

        const link = target.closest('a[href*="space.bilibili.com/"]');
        if (!link) {
            return;
        }

        const match = link.href.match(/space\.bilibili\.com\/(\d+)/);
        if (!match) {
            return;
        }

        const upUid = match[1];
        const nameSpan = link.querySelector("span");
        let upName = nameSpan ? nameSpan.textContent.trim() : "";
        if (!upName) {
            upName = (link.getAttribute("title") || link.textContent || "").trim();
        }

        event.preventDefault();
        event.stopPropagation();
        showUpContextMenu(event.clientX, event.clientY, upName, upUid);
    },
    true
);

// --------------------视频卡片右键菜单--------------------

const VIDEO_CONTEXT_CARD_SELECTOR = [
    "div.bili-video-card",
    "div.video-page-card-small",
    "li.bili-rank-list-video__item",
    "div.video-card",
    "li.rank-item",
    "div.video-card-reco",
    "div.video-card-common",
    "div.rank-wrap",
    "div.feed-card",
].join(",");

function escapeVideoTitleRegex(text) {
    return String(text || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function blockVideoFromCard(videoBv, titleText) {
    const title = String(titleText || "").trim();
    if (!title) {
        showPageToast("没有找到视频标题");
        return;
    }

    if (!Array.isArray(blockedParameter.blockedTitle_Array)) {
        blockedParameter.blockedTitle_Array = [];
    }

    const rule = blockedParameter.blockedTitle_UseRegular
        ? "^" + escapeVideoTitleRegex(title) + "$"
        : title;

    if (!blockedParameter.blockedTitle_Array.includes(rule)) {
        blockedParameter.blockedTitle_Array.push(rule);
    }

    blockedParameter.blockedTitle_Switch = true;

    try {
        GM_setValue("GM_blockedParameter", blockedParameter);
    } catch (error) {
        // 忽略存储失败
    }

    if (videoBv) {
        markBlocked(videoBv);
    }

    FuckYouBilibiliRecommendationSystem();
    showPageToast("已屏蔽该视频");
}

function fallbackCopyText(text) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    textarea.style.top = "0";
    document.body.appendChild(textarea);
    textarea.select();

    let ok = false;
    try {
        ok = document.execCommand("copy");
    } catch (error) {
        ok = false;
    }

    textarea.remove();
    return ok;
}

async function copySelectedComment(text) {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return;
        }
    } catch {
        // 剪贴板权限受限时使用已有的兼容复制方式。
    }
    if (!fallbackCopyText(text)) {
        showPageToast("复制失败，请重新选中文字后按 Ctrl+C");
    }
}

function copyVideoLinkText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(text).then(
            () => showPageToast("已复制视频链接"),
            () => showPageToast(fallbackCopyText(text) ? "已复制视频链接" : "复制失败")
        );
        return;
    }

    showPageToast(fallbackCopyText(text) ? "已复制视频链接" : "复制失败");
}

function showVideoCardContextMenu(x, y, videoBv, titleText, videoUrl) {
    const title = String(titleText || "").trim() || "视频";

    showActionContextMenu(x, y, title, [
        {
            id: "block",
            label: "屏蔽该视频",
            onSelect: () => blockVideoFromCard(videoBv, title),
        },
        {
            id: "copy",
            label: "复制视频链接",
            onSelect: () => copyVideoLinkText(videoUrl),
        },
    ]);
}

document.addEventListener(
    "contextmenu",
    (event) => {
        const target = event.target;
        if (!target || !target.closest) {
            return;
        }

        const link = target.closest('a[href*="/video/"]');
        if (!link) {
            return;
        }

        const card = link.closest(VIDEO_CONTEXT_CARD_SELECTOR);
        if (!card) {
            return;
        }

        const videoBv = getBvAndTitle(card);
        if (!videoBv) {
            return;
        }

        const info = videoInfoDict[videoBv] || {};
        const title =
            (info.videoTitle || "").trim() ||
            (link.getAttribute("title") || "").trim() ||
            (link.textContent || "").trim();

        let videoUrl = link.getAttribute("href") || info.videoLink || link.href || "";
        if (videoUrl.startsWith("//")) {
            videoUrl = "https:" + videoUrl;
        } else if (videoUrl.startsWith("/")) {
            videoUrl = "https://www.bilibili.com" + videoUrl;
        } else if (videoUrl.startsWith("file://www.bilibili.com/")) {
            videoUrl = "https://www.bilibili.com/" + videoUrl.slice("file://www.bilibili.com/".length);
        } else if (/^www\.bilibili\.com\//.test(videoUrl)) {
            videoUrl = "https://" + videoUrl;
        }
        videoUrl = videoUrl.split("?")[0].split("#")[0];

        event.preventDefault();
        event.stopPropagation();
        showVideoCardContextMenu(event.clientX, event.clientY, videoBv, title, videoUrl);
    },
    true
);

// --------------------弹幕悬浮菜单扩展--------------------

const DANMAKU_MENU_SELECTOR = ".bpx-player-contextmenu";
const DANMAKU_MENU_ITEM_SELECTOR = "li.bpx-player-dm";

function getDanmakuMenuText(item) {
    const textElement = item.querySelector(".bpx-player-dm-text");
    return textElement ? (textElement.textContent || "").trim() : "";
}

function decorateDanmakuMenu() {
    const menu = document.querySelector(DANMAKU_MENU_SELECTOR);
    if (!menu) {
        return;
    }

    const items = menu.querySelectorAll(DANMAKU_MENU_ITEM_SELECTOR);
    if (!items.length) {
        return;
    }

    items.forEach((item) => {
        if (item.querySelector(".bcv-dm-block-btn")) {
            return;
        }

        const text = getDanmakuMenuText(item);
        if (!text) {
            return;
        }

        const button = document.createElement("div");
        button.className = "bpx-player-dm-btn bcv-dm-block-btn";

        const label = document.createElement("span");
        label.textContent = "导入";

        button.appendChild(label);
        button.title = "添加为弹幕屏蔽词";
        button.setAttribute("role", "button");
        button.setAttribute("aria-label", "导入屏蔽词");

        button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();

            const currentItem = button.closest(DANMAKU_MENU_ITEM_SELECTOR);
            const currentText = currentItem ? getDanmakuMenuText(currentItem) : "";
            if (!currentText) {
                return;
            }

            addDanmakuWords([currentText]).then((result) => {
                if (!result.ok || result.duplicate || result.disabled) {
                    showPageToast(result.message);
                }
                if (!result.ok) {
                    console.warn("[BiliCleaner] " + result.message);
                }
            });
        });

        const shieldButton =
            Array.from(item.querySelectorAll(".bpx-player-dm-btn")).find(
                (element) => (element.textContent || "").trim() === "屏蔽"
            ) ||
            Array.from(item.children).find((element) => (element.textContent || "").trim() === "屏蔽");

        if (shieldButton) {
            item.insertBefore(button, shieldButton);
        } else {
            item.appendChild(button);
        }
    });
}

document.addEventListener(
    "mouseover",
    (event) => {
        if (!event.target || !event.target.closest) {
            return;
        }

        if (event.target.closest(".bpx-player-row-dm-wrap, .bpx-player-dm")) {
            setTimeout(decorateDanmakuMenu, 60);
        }
    },
    true
);

// ============================================================
// 评论过滤模块
// 说明：拦截 B 站评论接口（/x/v2/reply），在返回给页面前过滤
// 指定等级、关键词和 @ 评论，并清理选中的黄豆表情。
// ============================================================

const COMMENT_REPLY_API_KEYWORD = "/x/v2/reply";
const COMMENT_EMOJI_PACKAGE_URL = "https://api.bilibili.com/x/emote/package?ids=1&business=reply";
const COMMENT_EMOJI_TOKENS = [
    "[doge]",
    "[doge_金箍]",
    "[脱单doge]",
    "[笑哭]",
    "[星星眼]",
    "[微笑]",
    "[吃瓜]",
    "[打call]",
    "[OK]",
    "[辣眼睛]",
    "[呲牙]",
    "[歪嘴]",
    "[调皮]",
    "[妙啊]",
    "[嗑瓜子]",
    "[藏狐]",
    "[脸红]",
    "[嫌弃]",
    "[疑惑]",
    "[偷笑]",
    "[惊讶]",
    "[捂脸]",
    "[阴险]",
    "[呆]",
    "[抠鼻]",
    "[大笑]",
    "[哦呼]",
    "[点赞]",
    "[鼓掌]",
    "[尴尬]",
    "[疼]",
    "[思考]",
    "[再见]",
    "[翻白眼]",
    "[黑眼圈_金箍]",
];
const COMMENT_EMOJI_SET = new Set(COMMENT_EMOJI_TOKENS);

function stripCommentEmoji(reply) {
    const content = reply && reply.content;
    if (!content) {
        return false;
    }

    const selected = blockedParameter.commentBlockEmoji_Array;
    const selectAll = !Array.isArray(selected);
    const selectedSet = new Set(Array.isArray(selected) ? selected.map(String) : []);
    const emoteTokens = new Set();
    let changed = false;

    if (content.emote && typeof content.emote === "object") {
        for (const token of Object.keys(content.emote)) {
            const emote = content.emote[token];
            const blocked = selectAll
                ? (emote && Number(emote.package_id) === 1) || COMMENT_EMOJI_SET.has(token)
                : selectedSet.has(token);

            if (blocked) {
                emoteTokens.add(token);
                delete content.emote[token];
                changed = true;
            }
        }

        if (Object.keys(content.emote).length === 0) {
            delete content.emote;
        }
    }

    if (selectAll) {
        for (const token of COMMENT_EMOJI_TOKENS) {
            emoteTokens.add(token);
        }
    } else {
        for (const token of selectedSet) {
            emoteTokens.add(token);
        }
    }

    if (typeof content.message === "string" && content.message) {
        let message = content.message;

        for (const token of emoteTokens) {
            if (token && message.includes(token)) {
                message = message.split(token).join(" ");
            }
        }

        if (message !== content.message) {
            content.message = message;
            changed = true;
        }
    }

    return changed;
}

function getBlockedCommentLevels() {
    const levels = blockedParameter.commentBlockLevels_Array;
    if (!Array.isArray(levels)) {
        return [];
    }
    return levels.map(Number).filter((level) => level >= 0 && level <= 6);
}

function getCommentMentionNames(reply) {
    const content = reply && reply.content;
    if (!content) {
        return [];
    }

    let map = content.at_name_to_mid;
    if (typeof map === "string" && map.trim()) {
        try {
            map = JSON.parse(map);
        } catch (error) {
            map = null;
        }
    }

    if (!map || typeof map !== "object" || Array.isArray(map)) {
        return [];
    }

    return Object.keys(map).filter(Boolean);
}

function getCommentMentionInfo(reply) {
    const content = reply && reply.content;
    const names = getCommentMentionNames(reply);

    if (!content || !names.length) {
        return { hasMention: false, onlyMention: false };
    }

    let rest = String(content.message || "");

    names
        .slice()
        .sort((a, b) => b.length - a.length)
        .forEach((name) => {
            rest = rest.split("@" + name).join(" ");
        });

    rest = rest
        .replace(/[\s\u200b\u200c\u200d\ufeff]+/g, "")
        .replace(/[：:，,。.！!？?、；;~～]+/g, "");

    return {
        hasMention: true,
        onlyMention: rest.length === 0,
    };
}

function createCommentKeywordMatcher() {
    if (!blockedParameter.blockCommentKeywords_Switch || !commentWords.length) {
        return null;
    }
    if (blockedParameter.commentKeywordExact) {
        const keywords = new Set(commentWords);
        return (message) => keywords.has(message.trim());
    }
    return (message) => commentWords.some((word) => message.includes(word));
}

function filterCommentReplies(replies, state, levels, allowAtFilter) {
    if (!Array.isArray(replies)) {
        return replies;
    }

    return replies.filter((reply) => {
        if (!reply || typeof reply !== "object") {
            return false;
        }

        if (blockedParameter.blockCommentLevels_Switch) {
            const level = reply.member && reply.member.level_info ? reply.member.level_info.current_level : null;
            if (levels.includes(level)) {
                state.changed = true;
                return false;
            }
        }

        const message = reply.content && reply.content.message;
        if (state.matchesKeyword && typeof message === "string" && state.matchesKeyword(message)) {
            state.changed = true;
            return false;
        }

        if (blockedParameter.blockCommentEmoji_Switch && stripCommentEmoji(reply)) {
            state.changed = true;
        }

        if (
            allowAtFilter &&
            (blockedParameter.blockCommentAtOnly_Switch || blockedParameter.blockCommentAtWithText_Switch)
        ) {
            const mention = getCommentMentionInfo(reply);
            if (
                mention.hasMention &&
                ((mention.onlyMention && blockedParameter.blockCommentAtOnly_Switch) ||
                    (!mention.onlyMention && blockedParameter.blockCommentAtWithText_Switch))
            ) {
                state.changed = true;
                return false;
            }
        }

        if (Array.isArray(reply.replies) && reply.replies.length > 0) {
            const before = reply.replies.length;
            reply.replies = filterCommentReplies(reply.replies, state, levels, false);
            if (reply.replies.length !== before) {
                state.changed = true;
            }
        }

        return true;
    });
}

function filterCommentPayload(payload, allowAtFilter) {
    const state = { changed: false, matchesKeyword: createCommentKeywordMatcher() };
    const levels = getBlockedCommentLevels();

    if (Array.isArray(payload.replies)) {
        payload.replies = filterCommentReplies(payload.replies, state, levels, allowAtFilter);
    }

    if (Array.isArray(payload.top_replies)) {
        payload.top_replies = filterCommentReplies(payload.top_replies, state, levels, allowAtFilter);
    }

    if (Array.isArray(payload.hots)) {
        payload.hots = filterCommentReplies(payload.hots, state, levels, allowAtFilter);
    }

    return state.changed;
}

function installCommentReplyFilter() {
    const targetWindow = typeof unsafeWindow !== "undefined" && unsafeWindow ? unsafeWindow : window;

    try {
        if (targetWindow.__bcvCommentFilterInstalled) {
            return;
        }

        const originalFetch = targetWindow.fetch;
        if (typeof originalFetch !== "function") {
            return;
        }

        targetWindow.__bcvCommentFilterInstalled = true;

        targetWindow.fetch = function (...args) {
            return originalFetch.apply(targetWindow, args).then((response) => {
                if (!response) {
                    return response;
                }

                const url = response.url || "";
                if (!url.includes(COMMENT_REPLY_API_KEYWORD)) {
                    return response;
                }

                if (
                    !blockedParameter.blockCommentKeywords_Switch &&
                    !blockedParameter.blockCommentLevels_Switch &&
                    !blockedParameter.blockCommentEmoji_Switch &&
                    !blockedParameter.blockCommentAtOnly_Switch &&
                    !blockedParameter.blockCommentAtWithText_Switch
                ) {
                    return response;
                }

                const rootMatch = url.match(/[?&]root=(\d+)/);
                const isSubReply = url.includes("/x/v2/reply/reply") || (rootMatch && rootMatch[1] !== "0");

                return response
                    .clone()
                    .json()
                    .then((data) => {
                        if (!data || !data.data) {
                            return response;
                        }

                        if (!filterCommentPayload(data.data, !isSubReply)) {
                            return response;
                        }

                        const filteredResponse = new Response(JSON.stringify(data), {
                            status: response.status,
                            statusText: response.statusText,
                            headers: { "Content-Type": "application/json; charset=utf-8" },
                        });

                        Object.defineProperty(filteredResponse, "url", { value: response.url });

                        return filteredResponse;
                    })
                    .catch(() => response);
            });
        };
    } catch (error) {
        // 安装失败时保持原 fetch 不动，不影响其它功能
    }
}

// ============================================================
// 粉丝清理模块
// 说明：用当前账号的 Cookie/CSRF 调用 B 站接口，把不在白名单里的
// 粉丝移出。白名单需要先完整记录当前全部粉丝；默认不自动运行。
// ============================================================

const FAN_WHITELIST_KEY = "GM_biliFanWhitelistV2";
const FAN_CSRF_KEY = "GM_biliFanCsrf";
const FAN_CLEAN_INTERVAL = 10 * 60 * 1000;

function fanDelay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function getFanWhitelist() {
    const saved = GM_getValue(FAN_WHITELIST_KEY, null);
    return Array.isArray(saved?.ids) ? saved.ids : [];
}

function fanStatusMessage() {
    const saved = GM_getValue(FAN_WHITELIST_KEY, null);
    if (!saved) return "请先更新白名单";
    return "UID " + saved.uid + " · " + GM_getValue("GM_biliFanResult", "白名单已就绪");
}

function readFanCookie() {
    const current = document.cookie.match(/(?:^|;\s*)bili_jct=([0-9a-zA-Z]{32})(?:;|$)/);
    return current?.[1] || null;
}

// 每次操作都读取最新令牌，不把 Cookie 复制到脚本存储。
function getFanCsrf() {
    const token = readFanCookie();
    if (token) return token;
    const fallback = GM_getValue(FAN_CSRF_KEY, "");
    return /^[0-9a-zA-Z]{32}$/.test(fallback) ? fallback : null;
}

function fanCheckResponse(res, action) {
    if (res?.code === 0) return;
    const hint = {
        "-101": "请重新登录 B 站",
        "-111": "CSRF 已失效，请刷新页面或重新登录",
        "-352": "请求被拦截，请在 B 站完成验证后再试",
        "-412": "请求受限，请稍后再试"
    }[res?.code];
    throw new Error(action + "失败（" + (res?.code ?? "无响应码") + "）" +
        (hint || res?.message || "请检查网络及脚本的跨域请求权限"));
}

function biliApiRequest(method, url, data, nocache = false) {
    return new Promise((resolve) => {
        if (typeof GM_xmlhttpRequest !== "function") {
            resolve({});
            return;
        }

        try {
            GM_xmlhttpRequest({
                method,
                url,
                nocache,
                headers: {
                    "Referer": "https://www.bilibili.com/",
                    "Origin": "https://www.bilibili.com",
                    "Content-Type": "application/x-www-form-urlencoded",
                },
                data: data || undefined,
                timeout: 20000,
                onload: (response) => {
                    if ([401, 403, 412, 429].includes(response.status)) {
                        resolve({ code: response.status, message: "请求受限（HTTP " + response.status + "），请检查登录或稍后重试" });
                        return;
                    }
                    try {
                        resolve(JSON.parse(response.responseText || "{}"));
                    } catch (error) {
                        resolve({});
                    }
                },
                onerror: () => resolve({}),
                ontimeout: () => resolve({ message: "请求超时" }),
                onabort: () => resolve({ message: "请求被取消" }),
            });
        } catch (error) {
            resolve({});
        }
    });
}

async function readFanIds(uid) {
    const ids = new Set();
    let total, offset;
    for (let page = 1; page <= 100; page++) {
        const params = new URLSearchParams({ vmid: uid, pn: page, ps: 50 });
        if (offset && offset !== "rcmd") params.set("offset", offset);
        const res = await biliApiRequest("GET", "https://api.bilibili.com/x/relation/fans?" + params);
        fanCheckResponse(res, "读取粉丝第 " + page + " 页");
        const data = res.data;
        if (!Number.isSafeInteger(data?.total) || data.total < 0 || !Array.isArray(data.list)) {
            throw new Error("粉丝列表格式异常，已停止");
        }
        total ??= data.total;
        if (total !== data.total) throw new Error("读取期间粉丝数变化，请重试");
        if (!data.list.length) break;
        for (const fan of data.list) {
            const id = String(fan?.mid);
            if (!/^[1-9]\d*$/.test(id) || ids.has(id)) {
                throw new Error("粉丝 UID 无效或重复，已停止，请重试");
            }
            ids.add(id);
        }
        if (ids.size === total) return [...ids];
        if (ids.size > total) break;
        offset = data.offset;
        await fanDelay(350);
    }
    if (total === 0 && !ids.size) return [];
    throw new Error(`仅获取到 ${ids.size}/${total} 人，列表不完整，未保存或移出任何人`);
}

let fanCleanupRunning = false;

function initFanWhitelist() {
    return fanTask("init");
}

function runFanCleanup(isManual) {
    return fanTask(isManual ? "manual" : "auto");
}

async function fanTask(mode) {
    if (fanCleanupRunning) return { ok: false, message: "已有粉丝任务正在进行" };
    fanCleanupRunning = true;
    let removed = 0;
    const lockKey = "GM_biliFanTask";
    const owner = Math.random().toString(36).slice(2);
    const renew = () => GM_setValue(lockKey, { owner, expires: Date.now() + 90000 });
    const checkLock = () => {
        if (GM_getValue(lockKey, null)?.owner !== owner) throw new Error("其他页面已接管任务");
        renew();
    };
    try {
        if (GM_getValue(lockKey, null)?.expires > Date.now()) {
            return { ok: false, message: "其他页面正在处理粉丝，请稍后再试" };
        }
        renew();
        const nav = await biliApiRequest("GET", "https://api.bilibili.com/x/web-interface/nav");
        fanCheckResponse(nav, "检查登录状态");
        const uid = String(nav.data?.mid);
        if (!/^[1-9]\d*$/.test(uid) || nav.data.isLogin === false) throw new Error("请先登录 B 站");
        const saved = GM_getValue(FAN_WHITELIST_KEY, null);
        const csrf = getFanCsrf();
        const guard = () => {
            checkLock();
            const current = document.cookie.match(/(?:^|;\s*)DedeUserID=(\d+)/)?.[1];
            if (current && current !== uid) throw new Error("登录账号发生变化，请刷新页面");
            if (mode === "init") return;
            if (!saved?.ids?.length || !Array.isArray(saved.ids) || saved.uid !== uid) {
                throw new Error("当前账号没有可用白名单，请先更新白名单");
            }
            if (GM_getValue(FAN_WHITELIST_KEY, null)?.revision !== saved.revision) {
                throw new Error("白名单已变更，已停止");
            }
            if (mode === "auto" && !GM_getValue("GM_blockedParameter", {})?.fanCleaner_Switch) {
                throw new Error("自动清理已关闭");
            }
            if (!csrf || getFanCsrf() !== csrf) throw new Error("登录令牌缺失或已变化，请刷新页面");
        };
        guard();
        const ids = await readFanIds(uid);
        guard();
        if (mode === "init") {
            if (!ids.length) throw new Error("暂无粉丝，未更新白名单");
            GM_setValue(FAN_WHITELIST_KEY, { uid, ids, revision: owner });
            GM_setValue("GM_biliFanResult", "白名单已就绪");
            return { ok: true, message: `已记录 UID ${uid} 的 ${ids.length} 名粉丝` };
        }
        const allowed = new Set(saved.ids);
        const targets = ids.filter(id => !allowed.has(id));
        if (mode === "manual" && targets.length) {
            const sample = targets.slice(0, 10).join("、") + (targets.length > 10 ? "…" : "");
            if (!confirm(`账号 ${uid} 将移出 ${targets.length} 名白名单外粉丝。\nUID：${sample}\n不可撤销，确定继续？`)) {
                return { ok: false, message: "已取消，未移出任何人" };
            }
        }
        for (const id of targets) {
            if (removed) await fanDelay(1000);
            guard();
            const body = new URLSearchParams({ fid: id, act: 7, re_src: 11, csrf });
            const res = await biliApiRequest("POST", "https://api.bilibili.com/x/relation/modify", body.toString());
            fanCheckResponse(res, "移出 UID " + id + " ");
            removed++;
        }
        return { ok: true, removed, message: removed ? `已移出 ${removed} 名粉丝` : "没有需要清理的新粉丝" };
    } catch (error) {
        return { ok: false, removed, message: (removed ? `已移出 ${removed} 人，` : "") + error.message };
    } finally {
        fanCleanupRunning = false;
        if (GM_getValue(lockKey, null)?.owner === owner) GM_setValue(lockKey, null);
    }
}

let fanCleanupInterval = null;
let fanCleanupStartupTimer = null;

function scheduleFanCleaner() {
    if (fanCleanupInterval) {
        clearInterval(fanCleanupInterval);
        fanCleanupInterval = null;
    }
    if (fanCleanupStartupTimer) {
        clearTimeout(fanCleanupStartupTimer);
        fanCleanupStartupTimer = null;
    }

    if (!blockedParameter.fanCleaner_Switch) {
        return;
    }

    const check = async () => {
        if (!blockedParameter.fanCleaner_Switch) return;
        const result = await runFanCleanup(false);
        GM_setValue("GM_biliFanResult", new Date().toLocaleTimeString() + " 自动检查 · " + result.message);
        if (!result.ok) console.warn("[BiliCleaner] " + result.message);
        else if (result.removed) console.log("[BiliCleaner] " + result.message);
    };
    fanCleanupStartupTimer = setTimeout(check, 5000);
    fanCleanupInterval = setInterval(check, FAN_CLEAN_INTERVAL);
}

// ============================================================
// 弹幕屏蔽导入模块
// 说明：驱动播放器「屏蔽设定」界面，把 TXT / 多行文本逐条添加。
// 播放器 DOM 可能随 B 站更新变化，选择器集中在下面方便维护。
// ============================================================

const DANMAKU_BLOCK_INPUT_SELECTOR = ".bpx-player-block-add-input";
const DANMAKU_SETTINGS_BUTTON_SELECTORS = [
    ".video-settings-button",
    ".bpx-player-ctrl-setting",
    ".bpx-player-ctrl-btn[aria-label*='设置']",
];
const DANMAKU_BLOCK_MENU_TEXT = /屏蔽设定|屏蔽词|屏蔽列表/;

function waitMs(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForFunction(check, timeout = 5000, interval = 100) {
    return new Promise((resolve, reject) => {
        const start = Date.now();

        const tick = () => {
            let value;
            try {
                value = check();
            } catch (error) {
                value = null;
            }

            if (value) {
                resolve(value);
                return;
            }

            if (Date.now() - start >= timeout) {
                reject(new Error("等待超时"));
                return;
            }

            setTimeout(tick, interval);
        };

        tick();
    });
}

function queryFirst(selectors) {
    for (const selector of selectors) {
        const element = document.querySelector(selector);
        if (element) {
            return element;
        }
    }
    return null;
}

// 打开播放器的「屏蔽设定」
async function openDanmakuBlockSettings() {
    if (document.querySelector(DANMAKU_BLOCK_INPUT_SELECTOR)) {
        return true;
    }

    const direct = document.querySelector(".bpx-player-dm-setting-left-block-add");
    if (direct) {
        direct.click();
        try {
            await waitForFunction(() => document.querySelector(DANMAKU_BLOCK_INPUT_SELECTOR), 900, 60);
            return true;
        } catch {
            // 部分播放器版本需从设置下拉菜单进入。
        }
    }

    const settingsButton = queryFirst(DANMAKU_SETTINGS_BUTTON_SELECTORS);
    if (!settingsButton) {
        return false;
    }

    const box = document.querySelector(".bpx-player-ctrl-setting-box");
    if (!box || getComputedStyle(box).display === "none") {
        settingsButton.click();
        await waitMs(250);
    }

    const dropdown =
        document.querySelector(".bpx-player-ctrl-setting-box .bui-dropdown-wrap") ||
        document.querySelector(".bui-dropdown-wrap");

    if (!dropdown) {
        return false;
    }

    const name = dropdown.querySelector(".bui-dropdown-name");
    if (name) {
        name.click();
        await waitMs(200);
    }

    if (!dropdown.classList.contains("bui-dropdown-unfold")) {
        dropdown.classList.add("bui-dropdown-unfold");
    }

    const item =
        dropdown.querySelector('.bui-dropdown-item[data-value="BLOCK"]') ||
        Array.from(dropdown.querySelectorAll(".bui-dropdown-item")).find((element) =>
            DANMAKU_BLOCK_MENU_TEXT.test(element.textContent || "")
        );

    if (!item) {
        return false;
    }

    item.click();
    await waitMs(200);

    if (!document.querySelector(DANMAKU_BLOCK_INPUT_SELECTOR)) {
        const blockAdd = document.querySelector(".bpx-player-dm-setting-left-block-add");
        if (blockAdd) {
            blockAdd.click();
            await waitMs(150);
        }
    }

    try {
        await waitForFunction(() => document.querySelector(DANMAKU_BLOCK_INPUT_SELECTOR), 3000, 80);
        return true;
    } catch (error) {
        return false;
    }
}

function closeDanmakuBlockSettings() {
    const box = document.querySelector(".bpx-player-ctrl-setting-box");
    if (!box) {
        return;
    }

    const style = getComputedStyle(box);
    if (style.display === "none" || style.visibility === "hidden") {
        return;
    }

    const settingsButton = queryFirst(DANMAKU_SETTINGS_BUTTON_SELECTORS);
    if (settingsButton) {
        settingsButton.click();
    }
}

function findDanmakuAddButton(input) {
    const direct = input.parentElement
        ? input.parentElement.querySelector(".bui-area.bui-button-gray, button")
        : null;

    if (direct && /添加/.test((direct.textContent || "").trim())) {
        return direct;
    }

    const scopes = [
        input.closest(".bpx-player-block"),
        input.closest(".bui-dropdown-wrap"),
        input.closest(".bpx-player-setting"),
        input.parentElement,
    ].filter(Boolean);

    for (const scope of scopes) {
        const buttons = Array.from(scope.querySelectorAll("button, .bui-area, .bui-button"));
        const match = buttons.find((element) => /添加/.test((element.textContent || "").trim()));
        if (match) {
            return match;
        }
    }

    return null;
}

function splitDanmakuWords(text) {
    return [
        ...new Set(
            String(text || "")
                .split(/\r?\n/)
                .map((line) => line.trim())
                .filter(Boolean)
        ),
    ];
}

function isSlashRegexWord(word) {
    return /^\/.+\/[img]{0,3}$/.test(String(word || "").trim());
}

function isDanmakuVideoPage() {
    return /^https?:\/\/www\.bilibili\.com\/(?:video|list|bangumi\/play|medialist\/play)\//.test(location.href);
}

// 只核对当前分类的真实规则行，避免匹配标题、操作按钮或其他词的子串。
function playerHasDanmakuRule(item) {
    const tab = document.querySelector(".bpx-player-block-tab .bui-tabs-header-item-active");
    if (tab && tab.dataset.value !== String(item.type)) return false;
    const key = normalizeDanmakuDedupeKey(item.word, item.type);
    for (const row of document.querySelectorAll(".bpx-player-block-list-content")) {
        const text = row.getAttribute("title") || row.textContent;
        if (normalizeDanmakuDedupeKey(text, item.type) === key) return true;
    }
    return false;
}

async function selectDanmakuBlockTab(type) {
    const value = Number(type) === 1 ? "1" : "0";
    const tab = document.querySelector(
        `.bpx-player-block-tab .bui-tabs-header-item[data-value="${value}"]`
    );

    if (!tab) {
        return false;
    }

    if (!tab.classList.contains("bui-tabs-header-item-active")) {
        tab.click();
        await waitMs(180);
    }

    return true;
}

const DM_SYNC_RETRIES = 2;

function danmakuSyncBlocked(code) {
    return [-101, -111, -352, -412, -509, 401, 403, 412, 429].includes(Number(code));
}

// 只相信账号列表里的规则。读不到列表时重试读取，不能把读取失败当成空词库。
async function readDanmakuSyncSnapshot(report) {
    let result;
    for (let attempt = 0; attempt <= DM_SYNC_RETRIES; attempt++) {
        if (attempt) {
            report(`重试读取账号词库 ${attempt}/${DM_SYNC_RETRIES}`);
            await fanDelay(750 * attempt);
        }
        result = await fetchDanmakuBlockRules();
        if (result.ok || danmakuSyncBlocked(result.code)) break;
    }
    return result;
}

async function syncDanmakuAccount(items, report) {
    let missing = [...items.values()];
    let verified = 0, retries = 0, writes = 0;
    let reason = "", rules = null;
    const verify = async () => {
        const snapshot = await readDanmakuSyncSnapshot(report);
        if (!snapshot.ok) {
            reason = snapshot.message || "无法核对账号词库";
            return false;
        }
        rules = snapshot.rules;
        const keys = new Set(rules
            .filter((rule) => [0, 1].includes(Number(rule.type)))
            .map((rule) => normalizeDanmakuDedupeKey(rule.filter, rule.type)));
        missing = [...items.values()].filter((item) => !keys.has(item.key));
        verified = items.size - missing.length;
        return true;
    };

    report("正在核对账号词库…");
    // 登录后播放器可能已自行提交。等待其响应，再补写账号中缺少的规则。
    await fanDelay(450);
    if (await verify()) {
        for (let round = 0; missing.length && round <= DM_SYNC_RETRIES; round++) {
            if (round) {
                report(`正在复查 ${missing.length} 条未同步规则…`);
                await fanDelay(1000 * round);
                if (!(await verify()) || !missing.length) break;
            }
            const csrf = getFanCsrf();
            if (!csrf) {
                reason = "未取得登录令牌，请登录后重新导入";
                break;
            }
            retries = round;
            let blocked = false;
            reason = "";
            for (const [index, item] of missing.entries()) {
                const phase = round ? `第 ${round} 次重试` : "同步账号";
                report(`${phase} ${index + 1}/${missing.length}，已核实 ${verified}/${items.size} 条`);
                // 播放器用斜线区分输入类型，账号接口用 type=1 和正则正文。
                const filter = item.type === DM_BLOCK_TYPE_REGEX && item.word.endsWith("/")
                    ? canonicalDanmakuFilter(item.word, item.type).slice(1, -1)
                    : item.word;
                const result = await addDanmakuBlockRule(filter, csrf, item.type);
                writes++;
                if (!result.ok) {
                    reason = result.message;
                    blocked = danmakuSyncBlocked(result.code);
                    // 无响应时先回读，避免整个批次在断网时逐条超时。
                    if (blocked || result.code == null) break;
                }
                if (index + 1 < missing.length) await fanDelay(180);
            }
            report("正在回读账号词库，验证同步结果…");
            await fanDelay(650);
            if (!(await verify()) || blocked) break;
        }
    }
    return { verified, retries, writes, rules, reason: missing.length ? reason || "账号列表中仍未找到规则" : "" };
}

function danmakuSyncSummary(sync, total) {
    const parts = [`账号已验证 ${sync.verified}/${total} 条`];
    if (sync.retries) parts.push(`已自动重试 ${sync.retries} 次`);
    if (sync.verified < total) parts.push(`${total - sync.verified} 条未确认同步（${sync.reason}）`);
    return parts.join("，");
}


let danmakuImportActive = false;

async function addDanmakuWords(words, onProgress) {
    if (!isDanmakuVideoPage()) return { ok: false, message: "请在视频播放页使用弹幕屏蔽导入" };
    if (danmakuImportActive) return { ok: false, message: "已有导入任务，请稍后再试" };

    const items = new Map();
    let invalid = 0, flagged = 0;
    const flagHint = "播放器不支持 /.../i 等尾部标志，请使用 /.../";
    for (const word of splitDanmakuWords(Array.isArray(words) ? words.join("\n") : words)) {
        const type = isSlashRegexWord(word) ? DM_BLOCK_TYPE_REGEX : DM_BLOCK_TYPE_KEYWORD;
        if (type === DM_BLOCK_TYPE_REGEX) {
            const end = word.lastIndexOf("/");
            // 播放器按首尾斜线识别正则，带标志会被加入普通文本分类。
            if (end !== word.length - 1) {
                flagged++;
                continue;
            }
            try {
                new RegExp(word.slice(1, end), word.slice(end + 1));
            } catch {
                invalid++;
                continue;
            }
        }
        const key = normalizeDanmakuDedupeKey(word, type);
        if (!items.has(key)) items.set(key, { word, type, key });
    }
    if (!items.size) return { ok: false, message: flagged ? flagHint : invalid ? "正则表达式无效" : "没有可导入的屏蔽词" };

    danmakuImportActive = true;
    document.documentElement.classList.add("bcv-dm-importing");
    const previousInput = document.querySelector(DANMAKU_BLOCK_INPUT_SELECTOR);
    const previousValue = previousInput?.value || "";
    const previousTab = document.querySelector(".bpx-player-block-tab .bui-tabs-header-item-active")?.dataset.value;
    let pending = 0;
    let success = 0, skipped = 0, done = 0;
    let disabled = false;
    try {
        try {
            const opened = await openDanmakuBlockSettings().catch(() => false);
            // 先写播放器，账号未登录或读取接口不可用时也能使用本地规则。
            for (const item of items.values()) {
                let confirmed = false;
                if (opened) {
                    try {
                        const selected = await selectDanmakuBlockTab(item.type);
                        const input = document.querySelector(DANMAKU_BLOCK_INPUT_SELECTOR);
                        if (input && (selected || !document.querySelector(".bpx-player-block-tab"))) {
                            if (playerHasDanmakuRule(item)) {
                                skipped++;
                                confirmed = true;
                            } else {
                                const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
                                setter.call(input, item.word);
                                input.dispatchEvent(new Event("input", { bubbles: true }));
                                input.dispatchEvent(new Event("change", { bubbles: true }));
                                await waitMs(35);
                                const button = findDanmakuAddButton(input);
                                if (button && !button.disabled && !button.closest(".bui-button-disabled")) {
                                    button.click();
                                    await waitForFunction(() => playerHasDanmakuRule(item), 1200, 80);
                                    success++;
                                    confirmed = true;
                                    await waitMs(100);
                                }
                            }
                        }
                    } catch {
                        // 播放器重建或未出现相应规则行，稍后核对账号。
                    }
                }
                if (!confirmed) pending++;
                onProgress?.(++done, items.size);
            }
            const toggle = document.querySelector(".bpx-player-block-switch input[type=checkbox]");
            disabled = toggle?.checked === false;
        } finally {
            if (previousTab != null) {
                const tab = document.querySelector(`.bpx-player-block-tab .bui-tabs-header-item[data-value="${previousTab}"]`);
                if (tab && !tab.classList.contains("bui-tabs-header-item-active")) tab.click();
            }
            if (previousInput?.isConnected && previousInput.value !== previousValue) {
                previousInput.value = previousValue;
                previousInput.dispatchEvent(new Event("input", { bubbles: true }));
            }
            if (!previousInput) closeDanmakuBlockSettings();
            document.documentElement.classList.remove("bcv-dm-importing");
        }
        const sync = await syncDanmakuAccount(items, (phase) => onProgress?.(done, items.size, phase));
        const parts = [];
        if (success) parts.push(`播放器已添加 ${success} 条`);
        if (skipped) parts.push(`播放器中 ${skipped} 条已存在`);
        if (pending) parts.push(`播放器有 ${pending} 条未确认，请刷新后检查`);
        parts.push(danmakuSyncSummary(sync, items.size));
        if (invalid) parts.push(`跳过 ${invalid} 条无效正则`);
        if (flagged) parts.push(`跳过 ${flagged} 条，${flagHint}`);
        if (disabled) parts.push("播放器屏蔽开关已关闭，请在屏蔽设定中开启");
        return {
            ok: !pending && sync.verified === items.size,
            duplicate: skipped === items.size && !sync.writes,
            skipped, success, disabled, verified: sync.verified, rules: sync.rules,
            total: items.size, message: parts.join("，"),
        };
    } catch (error) {
        return { ok: false, message: "导入中断：" + error.message };
    } finally {
        document.documentElement.classList.remove("bcv-dm-importing");
        danmakuImportActive = false;
    }
}

// --------------------屏蔽词管理--------------------

const DM_BLOCK_LIST_URL = "https://api.bilibili.com/x/dm/filter/user";
const DM_BLOCK_ADD_URL = "https://api.bilibili.com/x/dm/filter/user/add";
const DM_BLOCK_DEL_URL = "https://api.bilibili.com/x/dm/filter/user/del";
const DM_BLOCK_TYPE_KEYWORD = 0;
const DM_BLOCK_TYPE_REGEX = 1;

const DANMAKU_TEMPLATE_GROUPS = [
    {
        id: "checkin",
        title: "打卡、空降、片尾类",
        patterns: [
            /^(前排|打卡|考古|挖坟|留名|第一|来了|空屏|空瓶|占领|独占|无人区|热乎|沙发|来啦|妈耶|上班|组准备|寿命|活过|活多久|发时间|刘明|贺电|挖坟|热一下|烫手|烫嘴|第一视角|空降成功|空降失败|前方高能|非战斗人员|调大亮度|调高音量|完结|撒花|完结撒花|撒花完结|存活|确认存活|在看)/,
            /^(前排|打卡|留名|空屏|前排|热乎|沙发|来了|来啦|空降|完结|撒花|存活)[!！？?.。,，～~]*$/,
            /^(签到|报道|报到|冒泡|路过|围观|顶|赞|支持|已阅|留爪|马克|mark|收藏|吃灰|三连|一键三连|下次一定|白嫖|投币|点赞|关注|转发|分享|打卡成功|打卡留念|前排围观|前排留名|火钳刘明|空降坐标|空降指路|进度条|高能预警|名场面|名场面打卡|泪目|燃|爷青回|考古成功|完结打卡|全剧终|未看先赞|养肥|养肥再看|攒着看|先赞后看|先看后赞)/,
            /^(第[一二三四五六七八九十0-9]+(遍|刷|次|集|个)|二刷|三刷|四刷|五刷|n刷|多刷|再刷|重温|重看|回看|二周目|三周目)/,
            /^(来了来了|来啦来啦|打卡打卡|前排前排|空降空降|完结完结|撒花撒花|留名留名)/,
        ].map((pattern) => pattern.source),
    },
    {
        id: "wish",
        title: "祈愿、上岸、接好运类",
        patterns: [
            /^(万一|舒服|中|抽我|还愿|许愿|保佑|接好运|接上岸|吸欧气|祈福|灵验|显灵|还个愿|来还愿)/,
            /(还愿|许愿|接好运|接上岸|吸欧气|祈福|灵验|显灵|沾沾|保佑|上岸)/,
            /(锦鲤|欧皇|非酋|转运|改运|逢考必过|考试顺利|顺利上岸|暴富|发财|脱单|健康|平安|好运|好运来|沾喜气|沾沾喜气|吸吸欧气|还愿成功|愿望成真|心想事成|万事如意|求保佑|求上岸|求锦鲤|求好运)/,
            /^(许愿|还愿|接好运|接上岸|吸欧气|祈福|求保佑|求上岸|求锦鲤|求好运)[!！？?.。,，～~]*$/,
            /^(锦鲤附体|欧气满满|好运连连|逢考必过|成功上岸|愿望成真)/,
        ].map((pattern) => pattern.source),
    },
    {
        id: "offtopic",
        title: "跑题、弹幕礼仪、指责类",
        patterns: [
            /(跑题|偏题|走题|废话|讲什么|讲到哪|有什么关系|扯的太远|弹幕礼仪|指责up)/,
            /(剧透|别剧透|剧透警告|不喜勿喷|理性讨论|弹幕素质|弹幕环境|引战|戾气|键盘侠|杠精|这也能杠|别杠|杠就是你对)/,
            /(抄袭|搬运|盗视频|营销号|标题党|恰饭|广告|引流|推广|带货|软广|硬广)/,
            /(素质|教养|礼貌|尊重|礼貌吗|素质呢|就这素质|什么人啊)/,
            /^(UP主|up主|博主|作者|楼主|楼上|楼下)/,
        ].map((pattern) => pattern.source),
    },
    {
        id: "meme",
        title: "烂梗、圈层、无意义短句类",
        patterns: [
            /(得意黑|无限进步|人民万岁|青青青满离|两年半|警觉|意味深|周深|二年级|差强人意|首当其冲|不以为然|不以为意|死亡|去世)/,
            /^(感觉会|插个|当你|看到我|看见我|如果看见|我还以为)/,
            /^(秒吃|秒赤|凉了|不火了|热热|来早了|来晚了|走遍|生日快乐)/,
            /(鸡你太美|小黑子|只因|坤坤|蔡徐坤|ikun|爱坤|荔枝|你干嘛|哎哟你干嘛|篮球|唱跳rap|rap|music)/,
            /(原神|启动|米哈游|mhy|塞尔达|任天堂|索尼|微软|腾讯|网易|鹰角|库洛|叠纸|游戏科学|黑神话|悟空)/,
            /(蚌埠住了|绷不住|抽象|缝合|地狱笑话|破防|小丑|嘴硬|硬洗|洗地|孝子|结晶|逆天|离谱|难绷|无语|笑死|笑不活了)/,
            /^(典|急了|乐|6|666|233|啊这|确实|正确的|中肯的|一针见血|说得好|有道理|很难不支持)$/,
        ].map((pattern) => pattern.source),
    },
    {
        id: "leveltime",
        title: "等级、年份、时间类",
        patterns: [
            /^(大会员|三级|3级|四级|4级|五级|5级|六级|6级|繁体|三级号|四级号|五级号|六级号)$/,
            /(2026|2027)年?/,
            /^(minute|min)$/,
            /^(LV[0-6]|lv[0-6]|[0-6]级号?|年度大会员|普通会员)$/,
            /(19[5-9]\d|20[0-2]\d)年?/,
            /^(第?[一二三四五六七八九十0-9]+(年|月|日|天|小时|分钟|秒|周|期))/,
            /^(min|minute|hour|day|week|month|year|sec|second)s?$/,
        ].map((pattern) => pattern.source),
    },
    {
        id: "ad",
        title: "广告、引流、联系方式类",
        patterns: [
            /(加微信|加v|加V|vx|VX|微信|QQ|qq群|Q群|群号|私信|私聊|联系我|联系方式|扫码|二维码|淘宝|拼多多|京东|闲鱼|代购|优惠券|领券|返利|兼职|日赚|月入|招人|招聘|接单|下单|购买|链接在|评论区链接|主页链接|小黄车|橱窗|商务合作)/,
            /(https?:\/\/|www\.|\.com|\.cn|\.net|\.top|\.xyz)/,
            /^(广告|推广|引流|恰饭|商务合作|联系我|私信我|看主页|主页有|链接在|点我|点击|戳我)/,
        ].map((pattern) => pattern.source),
    },
    {
        id: "spam",
        title: "重复、刷屏、纯符号类",
        patterns: [
            /^(.)\1{3,}$/,
            /^[.。!！?？~～,，、;；:：\-—_=+*#@%^&()（）\[\]【】{}<>《》\s]+$/,
            /^(哈|嘿|嘻|呵|草|6|啊|呀|哦|嗯|呃|哇|嘤|喵|嗷|呜|咕|噗|233)+$/,
        ].map((pattern) => pattern.source),
    },
    {
        id: "numbers",
        title: "数字、万级数据类",
        patterns: [
            /(?:\d{1,3}(?:,\d{3})+(?:[.．]\d+)?|\d+(?:[.．]\d+)?|[零一二三四五六七八九十百千万亿两]+)\s*(?:万|萬|[wW]|亿|億|千|[kK])\s*[+＋]?/,
        ].map((pattern) => pattern.source),
    },
];

async function fetchDanmakuBlockRules() {
    const response = await biliApiRequest("GET", DM_BLOCK_LIST_URL, undefined, true);
    if (!response || response.code !== 0) {
        return {
            ok: false,
            code: response?.code,
            message: response?.message || "读取屏蔽词失败，请检查登录和网络",
            rules: [],
        };
    }

    const rules = response.data?.rule;
    if (!Array.isArray(rules) || rules.some((rule) => !rule || rule.type == null || rule.filter == null)) {
        return { ok: false, message: "账号词库返回格式异常，已暂停写入", rules: [] };
    }
    return { ok: true, rules };
}

function normalizeDanmakuBlockFilter(text) {
    return String(text || "").trim();
}

function canonicalDanmakuFilter(filter, type) {
    const text = String(filter || "").trim();

    if (Number(type) !== DM_BLOCK_TYPE_REGEX) {
        return text;
    }

    const match = /^\/(.+)\/([img]{0,3})$/.exec(text);
    return match ? `/${match[1]}/${match[2]}` : `/${text}/`;
}

function normalizeDanmakuDedupeKey(filter, type) {
    const text = String(filter || "").trim();

    if (Number(type) === DM_BLOCK_TYPE_REGEX) {
        return "regex:" + canonicalDanmakuFilter(text, DM_BLOCK_TYPE_REGEX);
    }

    return "keyword:" + text.toLowerCase();
}

function formatDanmakuRule(rule) {
    if (!rule) {
        return "";
    }

    if (Number(rule.type) !== DM_BLOCK_TYPE_REGEX) {
        return String(rule.filter || "");
    }

    const text = String(rule.filter || "").trim();
    return /^\/.+\/[img]{0,3}$/.test(text) ? text : "/" + text + "/";
}

async function addDanmakuBlockRule(filter, csrf, type) {
    const body = [
        "type=" + (Number(type) === DM_BLOCK_TYPE_REGEX ? DM_BLOCK_TYPE_REGEX : DM_BLOCK_TYPE_KEYWORD),
        "filter=" + encodeURIComponent(filter),
        "csrf=" + encodeURIComponent(csrf),
    ].join("&");

    const response = await biliApiRequest("POST", DM_BLOCK_ADD_URL, body);

    if (response && response.code === 0) {
        return { ok: true, id: response.data && response.data.id ? response.data.id : 0 };
    }

    return { ok: false, code: response?.code, message: response?.message || "添加失败" };
}

async function deleteDanmakuBlockRules(ids, csrf) {
    if (!ids.length) {
        return true;
    }

    const body = "ids=" + ids.join(",") + "&csrf=" + encodeURIComponent(csrf);
    const response = await biliApiRequest("POST", DM_BLOCK_DEL_URL, body);
    return !!(response && response.code === 0);
}

// --------------------初始化--------------------

installCommentReplyFilter();
scheduleFanCleaner();

window.addEventListener("load", FuckYouBilibiliRecommendationSystem);
window.addEventListener("resize", FuckYouBilibiliRecommendationSystem);

function mutationCallback() {
    FuckYouBilibiliRecommendationSystem();
}

const observer = new MutationObserver(mutationCallback);
if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
}

FuckYouBilibiliRecommendationSystem();
