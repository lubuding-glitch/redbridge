// Centralised DOM selectors for xiaohongshu.com.
//
// The site changes its markup from time to time. When extraction breaks,
// this is usually the ONLY file that needs a fix — please open a PR!
// Each entry is a list of candidates tried in order.
globalThis.RB_SELECTORS = {
  // Search results page
  searchCard: ['section.note-item', '.feeds-container .note-item', '[data-v-note-item]'],
  cardLink: ['a.cover[href]', 'a[href*="/search_result/"]', 'a[href*="/explore/"]'],
  cardTitle: ['.footer .title span', '.footer .title', '.title span', '.title'],
  cardAuthor: ['.author .name', '.author-wrapper .name', '.card-bottom-wrapper .name', '.name'],
  cardLikes: ['.like-wrapper .count', '.like-wrapper', '.count'],

  // Note detail (full page or the modal opened over the feed)
  noteContainer: ['#noteContainer', '.note-container', '.note-detail-mask'],
  noteTitle: ['#detail-title', '.note-content .title'],
  noteDesc: ['#detail-desc .note-text', '#detail-desc', '.note-content .desc'],
  noteAuthor: ['.author-wrapper .username', '.author-container .username', '.author-wrapper .name', '.info .name'],
  noteDate: ['.note-content .bottom-container .date', '.note-content .date', '.bottom-container .date'],
  noteLikes: ['.engage-bar .like-wrapper .count', '.interact-container .like-wrapper .count', '.buttons .like-wrapper .count'],
  noteCollects: ['.engage-bar .collect-wrapper .count', '.interact-container .collect-wrapper .count'],
  noteTags: ['#detail-desc a.tag', '.note-content a.tag', '#hash-tag'],
  comment: [
    '.comments-container .parent-comment > .comment-item .content .note-text',
    '.comments-container .comment-item .content .note-text',
    '.comment-item .content',
  ],

  // Login wall / modal shown to logged-out visitors
  loginWall: ['.login-container', '.login-modal', '[class*="login-box"]', '.qrcode-img'],
};
