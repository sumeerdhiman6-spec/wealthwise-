from playwright.sync_api import sync_playwright
import pathlib
root = pathlib.Path(__file__).resolve().parent.parent
url = "file://" + str(root / "index.html")
out = root / "screenshots"
with sync_playwright() as p:
    b = p.chromium.launch()
    errs = []
    pg = b.new_page(viewport={"width": 1180, "height": 900}, device_scale_factor=1.5)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(url); pg.wait_for_timeout(300)
    pg.screenshot(path=str(out / "01_dashboard.png"), full_page=True)
    pg.add_style_tag(content=".topbar{position:static !important}")
    # validation errors: submit empty form
    pg.click("button[type=submit]")
    pg.fill("#fAmount", "-20")
    pg.click("button[type=submit]")
    pg.locator("#txForm").scroll_into_view_if_needed()
    pg.locator("#txForm").locator("xpath=..").screenshot(path=str(out / "02_validation.png"))
    # add a valid transaction
    pg.fill("#fTitle", "Team lunch"); pg.fill("#fAmount", "350"); pg.select_option("#fCategory", "Food")
    pg.click("button[type=submit]"); pg.wait_for_timeout(200)
    pg.locator("#budgetWrap").locator("xpath=..").screenshot(path=str(out / "03_budgets.png"))
    # filter list
    pg.fill("#qSearch", "stip"); pg.wait_for_timeout(150)
    pg.locator("#txTable").locator("xpath=../..").screenshot(path=str(out / "04_filtered_list.png"))
    pg.fill("#qSearch", "")
    pg.locator("#donutWrap").locator("xpath=..").screenshot(path=str(out / "05_donut.png"))
    pg.locator("#barWrap").locator("xpath=..").screenshot(path=str(out / "06_bars.png"))
    pg.evaluate("window.scrollTo(0,0)")
    # persistence check
    pg.reload(); pg.wait_for_timeout(200)
    persisted = pg.locator("#txTable tbody tr", has_text="Team lunch").count()
    # mobile
    m = b.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    m.goto(url); m.wait_for_timeout(300)
    m.screenshot(path=str(out / "07_mobile.png"), full_page=False)
    hs = m.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    print("console/page errors:", errs); print("persisted after reload:", persisted); print("mobile no horizontal overflow:", hs)
    b.close()
