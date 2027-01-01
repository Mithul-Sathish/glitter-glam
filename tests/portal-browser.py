"""Run with Python Playwright and installed Chromium. Optional argument: unpacked ZIP root."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
import threading

from playwright.sync_api import sync_playwright


class Server(ThreadingHTTPServer):
    request_queue_size = 128


class Files(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def exercise(browser, url):
    page = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True,
                            is_mobile=True, device_scale_factor=2)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.on("console", lambda m: errors.append(m.text) if m.type in ("error", "warning") else None)
    page.on("requestfailed", lambda req: errors.append(req.url))
    page.on("response", lambda res: errors.append(res.url) if res.status >= 400 else None)
    page.add_init_script("""
        window.calls = [];
        const game = {};
        for (const event of ['loadingStart','loadingStop','gameplayStart','gameplayStop']) {
          game[event] = () => calls.push(event);
        }
        window.CrazyGames = { SDK: { init: async () => {}, game,
          data: {getItem: () => null, setItem: () => {}} } };
    """)

    def boot():
        if page.url == "about:blank":
            page.goto(url)
        else:
            page.reload()
        page.wait_for_selector("#splash.hidden", state="attached")
        page.evaluate("""async () => {
          const {G} = await import('./src/game.js');
          window.save = (await import('./src/save.js')).save;
          window.scene = () => G.scene;
          window.nodes = (n = scene().root) => n.visible
            ? [n, ...n.children.flatMap(nodes)] : [];
        }""")
        page.wait_for_timeout(550)  # let entrance animations settle

    def expect(*steps):
        expected = ["loadingStart", "loadingStop", *("gameplay" + s for s in steps)]
        actual = page.evaluate("calls")
        assert actual == expected, (actual, expected)
        assert not errors, errors

    def tap(selector, until):
        point = page.evaluate("""() => {
          const n = nodes().find(n => """ + selector + """);
          const b = n.getBounds();
          return [b.x+b.width/2, b.y+b.height/2];
        }""")
        page.touchscreen.tap(*point)
        page.wait_for_function("() => " + until)
        page.wait_for_timeout(400)

    for _ in range(2):  # fresh, then reload during onboarding
        boot()
        expect("Start")
    tap("n.text==='Skip'", "scene().constructor.name==='MenuScene'")
    expect("Start", "Stop")

    # Use a returning fixture with a second owned dress and a pending Daily.
    page.evaluate("""async () => {
      Object.assign(save, {shows: 2, earned: 970, coins: 880, battle: {played: 2}});
      save.owned = [...new Set([...save.owned, 'dress_day_pink', 'dress_mini_sky'])];
      (await import('./src/save.js')).persist();
    }""")
    boot()
    expect()
    assert page.evaluate("nodes().some(n => n.text===\"Claim today's reward\")")
    tap("n.iconKind==='close'", "!nodes().some(n=>n.text?.includes('Claim today'))")
    expect()
    tap("n.text==='Wardrobe'", "scene().constructor.name==='WardrobeScene'")
    expect("Start")
    for dress in ["dress_mini_sky", "dress_day_pink"]:
        tap(f"n.itemId==='{dress}'", f"save.eq.dress==='{dress}'")
        expect("Start")
    page.evaluate("dispatchEvent(new Event('blur')); dispatchEvent(new Event('focus'))")
    page.set_viewport_size({"width": 844, "height": 390})
    page.wait_for_function("() => scene().portrait === false")
    expect("Start")
    tap("n.text==='SNAP'", "!!scene().modal")
    expect("Start", "Stop")
    tap("n.iconKind==='close'", "!scene().modal")
    expect("Start", "Stop", "Start")
    tap("n.iconKind==='back' && n.getBounds().x<70", "scene().constructor.name==='MenuScene'")
    expect("Start", "Stop", "Start", "Stop")
    assert page.evaluate("save.coins===880 && save.eq.dress==='dress_day_pink'")
    page.close()


if __name__ == "__main__":
    root = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parents[1]
    with Server(("127.0.0.1", 0), partial(Files, directory=str(root))) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with pw.chromium.launch(executable_path=shutil.which("chromium")) as browser:
                exercise(browser, f"http://127.0.0.1:{server.server_port}/?portal=crazygames")
        finally:
            server.shutdown()
    print("Passed fresh, reload, returning Wardrobe and panel lifecycle with a mock SDK.")
