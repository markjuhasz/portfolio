self.__MIDDLEWARE_MATCHERS = [
  {
    "regexp": "^\\/demos\\/ux-research-repository(?:\\/(_next\\/data\\/[^/]{1,}))?\\/case-studies(?:\\/((?:[^\\/#\\?]+?)(?:\\/(?:[^\\/#\\?]+?))*))?(\\.json|\\.rsc|\\.segments\\/.+\\.segment\\.rsc)?[\\/#\\?]?$",
    "originalSource": "/case-studies/:path*"
  }
];self.__MIDDLEWARE_MATCHERS_CB && self.__MIDDLEWARE_MATCHERS_CB()