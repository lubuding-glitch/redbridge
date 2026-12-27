// Centralised DOM selectors for desktop & mobile xiaohongshu.com.
//
// The site changes its markup from time to time. When extraction breaks,
// this is usually the ONLY file that needs a fix — please open a PR!
// Each entry is a list of candidates tried in order.
globalThis.RB_SELECTORS = {
  // Search results & feed cards (desktop + mobile web)
  searchCard: [
    'section.note-item',
    '.feeds-container .note-item',
    '[data-v-note-item]',
    '.search-note-item',
    '.m-note-card',
    '.note-card',
  ],
  cardLink: [
    'a.cover[href]',
    'a[href*="/search_result/"]',
    'a[href*="/explore/"]',
    'a[href*="/discovery/item/"]',
    'a[href*="/note/"]',
  ],
  cardTitle: ['.footer .title span', '.footer .title', '.note-title', '.title span', '.title'],
  cardAuthor: ['.author .name', '.author-wrapper .name', '.card-bottom-wrapper .name', '.user-name', '.name'],
  cardLikes: ['.like-wrapper .count', '.like-count', '.like-wrapper', '.count'],

  // Sponsor / ad tags rendered on cards or note detail pages
  sponsorBadge: ['.sponsor-tag', '.ad-tag', '[class*="sponsor"]', '[class*="ad-badge"]'],

  // Note detail (full page, modal over feed, or mobile web note view)
  noteContainer: ['#noteContainer', '.note-container', '.note-detail-mask', '.note-view-container', '.note-scroller'],
  noteTitle: ['#detail-title', '.note-content .title', '.note-title', 'h1.title'],
  noteDesc: ['#detail-desc .note-text', '#detail-desc', '.note-content .desc', '.note-desc', '[class*="note-text"]'],
  noteAuthor: [
    '.author-wrapper .username',
    '.author-container .username',
    '.author-wrapper .name',
    '.user-info .user-nickname',
    '.info .name',
  ],
  noteDate: ['.note-content .bottom-container .date', '.note-content .date', '.bottom-container .date', '.publish-date'],
  noteLikes: [
    '.engage-bar .like-wrapper .count',
    '.interact-container .like-wrapper .count',
    '.buttons .like-wrapper .count',
    '.bottom-bar .like-count',
  ],
  noteCollects: [
    '.engage-bar .collect-wrapper .count',
    '.interact-container .collect-wrapper .count',
    '.bottom-bar .collect-count',
  ],
  noteTags: ['#detail-desc a.tag', '.note-content a.tag', '#hash-tag', 'a.hash-tag'],
  comment: [
    '.comments-container .parent-comment > .comment-item .content .note-text',
    '.comments-container .comment-item .content .note-text',
    '.comment-item .comment-text',
    '.comment-item .content',
  ],

  // Login wall / modal shown to logged-out visitors
  loginWall: ['.login-container', '.login-modal', '[class*="login-box"]', '.qrcode-img'],
};
