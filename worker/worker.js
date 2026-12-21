// HeadOffice 投单页的登录小服务（Cloudflare Worker）
// 只做一件事：拿 GitHub 返回的一次性 code 换登录凭证，再把凭证交回投单页。
// 需要在 Cloudflare 里设置两个变量：CLIENT_ID（普通变量）、CLIENT_SECRET（加密的 Secret）。
const PAGE = "https://carlosdjy.github.io/hq-board/";

function text(msg, status = 200) {
  return new Response(msg, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const callback = url.origin + "/callback";

    if (url.pathname === "/login") {
      const state = crypto.randomUUID();
      const gh = new URL("https://github.com/login/oauth/authorize");
      gh.searchParams.set("client_id", env.CLIENT_ID);
      gh.searchParams.set("redirect_uri", callback);
      gh.searchParams.set("state", state);
      return new Response(null, {
        status: 302,
        headers: {
          Location: gh.toString(),
          "Set-Cookie": `hq_state=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
        },
      });
    }

    if (url.pathname === "/callback") {
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");
      const m = (req.headers.get("Cookie") || "").match(/(?:^|;\s*)hq_state=([^;]+)/);
      if (!code || !state || !m || m[1] !== state) {
        return text("登录校验失败，请回到投单页重新点“用 GitHub 登录”。", 400);
      }
      const r = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "hq-board-auth" },
        body: JSON.stringify({ client_id: env.CLIENT_ID, client_secret: env.CLIENT_SECRET, code, redirect_uri: callback }),
      });
      const j = await r.json();
      if (!j.access_token) {
        return text("登录失败：" + (j.error_description || j.error || "未知错误") + "。请回到投单页重试。", 400);
      }
      const frag = new URLSearchParams({
        token: j.access_token,
        exp: String(Date.now() + (Number(j.expires_in) || 28800) * 1000),
      });
      return new Response(null, {
        status: 302,
        headers: {
          Location: PAGE + "#" + frag.toString(),
          "Set-Cookie": "hq_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0",
          "Cache-Control": "no-store",
        },
      });
    }

    return text("HeadOffice 投单页登录服务。请从 " + PAGE + " 进入。");
  },
};
