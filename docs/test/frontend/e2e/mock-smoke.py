"""RBAC 前端 mock 模式冒烟测试（Playwright）。

前置条件：Vite 开发服务器已在 http://127.0.0.1:5173 启动，且 VITE_USE_MOCK=true。
"""

import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE_URL = "http://127.0.0.1:5173"
SHOT_DIR = Path(__file__).resolve().parent.parent / "screenshots"
SHOT_DIR.mkdir(parents=True, exist_ok=True)

checks: list[str] = []


def check(condition: bool, label: str) -> None:
    if not condition:
        print(f"[FAIL] {label}")
        sys.exit(1)
    checks.append(label)
    print(f"[PASS] {label}")


def main() -> None:
    console_errors: list[str] = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, channel="msedge")
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)

        page.goto(f"{BASE_URL}/login")
        page.wait_for_load_state("networkidle")
        check(page.locator("h1", has_text="辰光 Agent").count() > 0, "登录页加载")

        captcha = page.locator('div[title="点击刷新验证码"] span').inner_text().strip()
        check(len(captcha) == 4, f"mock 验证码可见（{captcha}）")

        page.fill("#username", "admin")
        page.fill("#password", "123456")
        page.fill("#captcha", captcha)
        page.click('button[type="submit"]')

        page.wait_for_url(f"{BASE_URL}/", timeout=15000)
        page.get_by_text("工作台", exact=True).first.wait_for(timeout=15000)
        check(page.get_by_text("工作台", exact=True).count() > 0, "登录后进入工作台")
        check(page.get_by_text("Agent管理", exact=True).count() > 0, "超级管理员可见 Agent 菜单")
        check(page.get_by_text("系统管理", exact=True).count() > 0, "超级管理员可见系统管理菜单")
        page.screenshot(path=str(SHOT_DIR / "01-dashboard.png"), full_page=True)

        page.goto(f"{BASE_URL}/system/users")
        page.get_by_role("button", name="添加用户").wait_for(timeout=15000)
        check(page.get_by_role("button", name="添加用户").count() > 0, "用户管理显示添加用户按钮")

        page.goto(f"{BASE_URL}/agents")
        page.get_by_role("button", name="新建Agent").wait_for(timeout=15000)
        check(page.get_by_role("button", name="新建Agent").count() > 0, "Agent 列表显示新建按钮")
        page.screenshot(path=str(SHOT_DIR / "02-agents.png"), full_page=True)

        page.goto(f"{BASE_URL}/403")
        page.get_by_text("无权限访问该页面").wait_for(timeout=15000)
        check(page.get_by_text("无权限访问该页面").count() > 0, "403 页面可访问")
        page.screenshot(path=str(SHOT_DIR / "03-forbidden.png"), full_page=True)

        browser.close()

    if console_errors:
        print("[WARN] 浏览器控制台错误：")
        for item in console_errors:
            print("  -", item)
    else:
        print("[PASS] 无浏览器控制台错误")

    print(f"\n共 {len(checks)} 项冒烟检查通过")


if __name__ == "__main__":
    main()
