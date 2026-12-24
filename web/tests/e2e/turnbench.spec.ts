import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { expect, test } from "@playwright/test";

const OUT_DIR = path.resolve(__dirname, "../../out");

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
};

const CSP_HEADER =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; worker-src 'self' blob:; connect-src 'self' wss://*.livekit.cloud https://*.livekit.cloud; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

async function startStaticEdgeMockServer(): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");

    if (reqUrl.pathname === "/api/snapshot" && req.method === "GET") {
      const payload = JSON.stringify({
        service: "turnbench-rtc",
        runtime: "edge-fallback",
        fallback_reason: "livekit-unconfigured",
        livekit_configured: false,
        rtc_mode: "browser-loopback",
        utc_date: "2026-12-23",
        quotas: {
          ip_hourly_limit: 3,
          ip_hourly_window_seconds: 3600,
          daily_session_limit: 25,
          daily_sessions_used: 0,
          session_ttl_seconds: 45,
        },
        queue_lab_defaults: {
          unbounded_label: "Unbounded FIFO",
          bounded_maxsize: 80,
          bounded_policy: "drop_oldest",
        },
        benchmark_artifact_status: "signed-verified",
        generated_at: "2026-12-23T00:00:00Z",
      });
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "X-Demo-Runtime": "edge-fallback",
        "X-Fallback-Reason": "livekit-unconfigured",
        "Permissions-Policy": "camera=(), microphone=(self), geolocation=()",
        "Content-Security-Policy": "default-src 'none'",
      });
      res.end(payload);
      return;
    }

    if (reqUrl.pathname === "/api/rtc/token" && req.method === "POST") {
      const payload = JSON.stringify({
        mode: "browser-loopback",
        runtime: "edge-fallback",
        fallback_reason: "livekit-unconfigured",
        token: null,
        url: null,
        room: "turnbench-demo",
        identity: "peer-e2e",
        ttl: 45,
      });
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "X-Demo-Runtime": "edge-fallback",
        "X-Fallback-Reason": "livekit-unconfigured",
        "Permissions-Policy": "camera=(), microphone=(self), geolocation=()",
      });
      res.end(payload);
      return;
    }

    let relPath = decodeURIComponent(reqUrl.pathname);
    if (relPath === "/") {
      relPath = "/index.html";
    }
    const candidate = path.resolve(OUT_DIR, `.${relPath}`);
    if (!candidate.startsWith(OUT_DIR)) {
      res.writeHead(403);
      res.end("forbidden");
      return;
    }

    let filePath = candidate;
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      if (fs.existsSync(`${candidate}.html`)) {
        filePath = `${candidate}.html`;
      } else {
        res.writeHead(404);
        res.end("not found");
        return;
      }
    }

    const ext = path.extname(filePath).toLowerCase();
    const ct = MIME_TYPES[ext] ?? "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": ct,
      "Permissions-Policy": "camera=(), microphone=(self), geolocation=()",
      "Content-Security-Policy": CSP_HEADER,
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
    });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test.describe("TurnBench RTC Static Export E2E", () => {
  test("verifies pc1 <-> pc2 loopback, AudioWorklet barge-in latency, queue lab, go_away, and zero CSP/console errors", async ({
    page,
  }) => {
    const server = await startStaticEdgeMockServer();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const cspViolations: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    await page.addInitScript(() => {
      window.addEventListener("securitypolicyviolation", (ev) => {
        (window as unknown as { __cspViolations?: string[] }).__cspViolations ??= [];
        (window as unknown as { __cspViolations: string[] }).__cspViolations.push(
          `${ev.violatedDirective}:${ev.blockedURI}`,
        );
      });
    });

    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(server.baseUrl, { waitUntil: "networkidle" });

      const suiteNav = page.getByTestId("suite-nav-strip");
      await expect(suiteNav.getByRole("link", { name: "ActGuard Console" })).toHaveAttribute(
        "href",
        "https://actguard-console.basespan.workers.dev",
      );
      await expect(suiteNav.getByRole("link", { name: "VeriLedger Explorer" })).toHaveAttribute(
        "href",
        "https://veriledger-edge.basespan.workers.dev",
      );
      await expect(suiteNav.getByRole("link", { name: "Chaos & Trace Bench" })).toHaveAttribute(
        "href",
        "https://actguard-infra-chaos-edge.basespan.workers.dev",
      );
      await expect(suiteNav.getByRole("link", { name: "TurnBench RTC" })).toHaveAttribute(
        "href",
        "https://turnbench-rtc.basespan.workers.dev",
      );
      await expect(suiteNav.getByText("TurnBench RTC")).toHaveAttribute("aria-current", "page");

      // Design system verification (Desktop 1440x900): Telemetry Reduction Sheet invariants
      await expect(page.locator("h1")).toHaveCount(1);

      const desktopDesignCheck = await page.evaluate(() => {
        const obsidian = document.querySelector(".obsidian-bar");
        const suiteNavEl = document.querySelector('[data-testid="suite-nav-strip"]');
        const panels = Array.from(document.querySelectorAll(".sheet-panel"));
        const logs = Array.from(document.querySelectorAll(".event-log"));
        const badges = Array.from(document.querySelectorAll(".badge"));
        const labels = Array.from(
          document.querySelectorAll(".suite-nav-label, .telemetry-cell-label, .sheet-heading"),
        );

        const obsidianRect = obsidian?.getBoundingClientRect();
        const suiteRect = suiteNavEl?.getBoundingClientRect();

        return {
          obsidianPosition: obsidian ? getComputedStyle(obsidian).position : null,
          obsidianBg: obsidian ? getComputedStyle(obsidian).backgroundColor : null,
          suiteNavBelowObsidian:
            obsidianRect && suiteRect ? suiteRect.top >= obsidianRect.bottom - 1 : false,
          suiteNavBg: suiteNavEl ? getComputedStyle(suiteNavEl).backgroundColor : null,
          panelShadows: panels.map((el) => getComputedStyle(el).boxShadow),
          panelRadii: panels.map((el) => getComputedStyle(el).borderRadius),
          logBackgrounds: logs.map((el) => getComputedStyle(el).backgroundColor),
          logColors: logs.map((el) => getComputedStyle(el).color),
          badgeRadii: badges.map((el) => getComputedStyle(el).borderRadius),
          labelTextTransforms: labels.map((el) => getComputedStyle(el).textTransform),
        };
      });

      expect(desktopDesignCheck.obsidianPosition).toBe("sticky");
      expect(desktopDesignCheck.obsidianBg).toBe("rgb(17, 22, 29)");
      expect(desktopDesignCheck.suiteNavBelowObsidian).toBe(true);
      expect(desktopDesignCheck.suiteNavBg).toBe("rgb(236, 239, 243)");
      expect(desktopDesignCheck.panelShadows.length).toBeGreaterThanOrEqual(4);
      for (const shadow of desktopDesignCheck.panelShadows) {
        expect(shadow).toBe("none");
      }
      for (const radius of desktopDesignCheck.panelRadii) {
        expect(radius).toBe("6px");
      }
      expect(desktopDesignCheck.logBackgrounds.length).toBe(2);
      for (const bg of desktopDesignCheck.logBackgrounds) {
        expect(bg).toBe("rgb(248, 250, 252)");
      }
      for (const color of desktopDesignCheck.logColors) {
        expect(color).toBe("rgb(15, 23, 42)");
      }
      expect(desktopDesignCheck.badgeRadii.length).toBeGreaterThanOrEqual(4);
      for (const radius of desktopDesignCheck.badgeRadii) {
        expect(radius).toBe("4px");
      }
      for (const tt of desktopDesignCheck.labelTextTransforms) {
        expect(tt).toBe("none");
      }

      // 1. Runtime pill driven by X-Demo-Runtime, 45s TTL quota chips & signed U2a-CRJ artifact
      await expect(page.getByTestId("runtime-pill")).toContainText("EDGE FALLBACK");
      await expect(page.getByTestId("quota-chip")).toContainText("3/hr IP · 0/25 day · 45s TTL");
      await expect(page.getByTestId("ttl-countdown")).toContainText("45.0s ready");
      await expect(page.getByTestId("u2a-crj-status-badge")).toContainText(
        "Signed Verified · u2a-crj-bench-25pjs",
      );
      await expect(page.getByTestId("u2a-crj-benchmark-card")).toContainText("NVIDIA L4 (23034 MiB");
      await expect(page.getByTestId("u2a-crj-stt-metrics")).toContainText("114.75 ms");
      await expect(page.getByTestId("u2a-crj-tts-metrics")).toContainText("91.47 ms");
      await expect(page.getByTestId("u2a-crj-e2e-p50")).toContainText("206.38 ms");
      await expect(page.getByTestId("u2a-crj-sha256")).toContainText("sha256:8168fc36c7b19d9c");

      // 2. Start pc1 <-> pc2 WebRTC loopback + AudioWorklet
      await page.getByTestId("start-loopback-btn").click();
      await expect(page.getByTestId("ice-state-badge")).toContainText(/ICE: (connected|completed)/, {
        timeout: 10_000,
      });

      // Wait briefly for DataChannel ping/pong RTT and AudioWorklet frame delta
      await expect(page.getByTestId("metric-webrtc-rtt")).not.toHaveText("--", {
        timeout: 5_000,
      });
      await expect(page.getByTestId("metric-frame-delta")).not.toHaveText("--", {
        timeout: 5_000,
      });

      // 3. Trigger synthetic speech-band barge-in interrupt and verify measured latency
      await page.getByTestId("trigger-barge-in-btn").click();
      await expect(page.getByTestId("metric-bargein-latency")).not.toHaveText("--", {
        timeout: 5_000,
      });
      const bargeInText = await page.getByTestId("metric-bargein-latency").innerText();
      expect(bargeInText).toMatch(/^\d+\.\d+ ms$/);

      // Disconnect cleanly
      await page.getByTestId("stop-loopback-btn").click();
      await expect(page.getByTestId("ice-state-badge")).toContainText("disconnected");

      // 4. Verify Unbounded FIFO vs Bounded maxsize=80 Drop-Oldest tail-latency collapse
      const unboundedP99Text = await page.getByTestId("unbounded-p99").innerText();
      const boundedP99Text = await page.getByTestId("bounded-p99").innerText();
      const unboundedP99 = Number.parseFloat(unboundedP99Text);
      const boundedP99 = Number.parseFloat(boundedP99Text);
      expect(unboundedP99).toBeGreaterThan(boundedP99);
      await expect(page.getByTestId("bounded-peak-depth")).toContainText("80 frames");
      const boundedDropped = Number.parseInt(
        await page.getByTestId("bounded-dropped").innerText(),
        10,
      );
      expect(boundedDropped).toBeGreaterThan(0);
      await expect(page.getByTestId("queue-tail-reduction")).toContainText(
        /p99 tail latency reduced by [1-9]\d*%/,
      );

      // 5. Verify LiveKit go_away graceful room-rotation simulator + 45s hard TTL kick control
      await page.getByTestId("simulate-go-away-btn").click();
      await expect(page.getByTestId("go-away-phase")).toHaveText("go_away_received");
      await expect(page.getByTestId("go-away-phase")).toHaveClass(/badge--quarantine/);
      const quarantineShadow = await page
        .getByTestId("go-away-phase")
        .evaluate((el) => getComputedStyle(el).boxShadow);
      expect(quarantineShadow).toContain("rgb(180, 83, 9)");
      await page.getByTestId("advance-go-away-btn").click();
      await expect(page.getByTestId("go-away-phase")).toHaveText("prewarming_standby");
      await page.getByTestId("advance-go-away-btn").click();
      await expect(page.getByTestId("go-away-phase")).toHaveText("draining_turn");
      await page.getByTestId("advance-go-away-btn").click();
      await expect(page.getByTestId("go-away-phase")).toHaveText("cutover_complete");
      await expect(page.getByTestId("go-away-active-room")).toHaveText("turnbench-standby-02");
      await expect(page.getByTestId("go-away-cutover-count")).toContainText("1 cutovers · 0 dropped");

      await page.getByTestId("force-ttl-kick-btn").click();
      await expect(page.getByTestId("go-away-phase")).toHaveText("hard_ttl_disconnected");
      await expect(page.getByTestId("go-away-log")).toContainText(
        "Hard 45s TTL reached -> room.disconnect() enforced",
      );

      const recordedCsp = await page.evaluate(
        () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
      );
      cspViolations.push(...recordedCsp);
      const desktopOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );

      expect(desktopOverflow).toBe(false);
      expect(cspViolations).toEqual([]);
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      await server.close();
    }
  });

  test("mobile 390x844 layout renders with zero horizontal overflow, all 4 suite links, and zero CSP/console errors", async ({
    page,
  }) => {
    const server = await startStaticEdgeMockServer();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));
    await page.addInitScript(() => {
      window.addEventListener("securitypolicyviolation", (ev) => {
        (window as unknown as { __cspViolations?: string[] }).__cspViolations ??= [];
        (window as unknown as { __cspViolations: string[] }).__cspViolations.push(
          `${ev.violatedDirective}:${ev.blockedURI}`,
        );
      });
    });

    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(server.baseUrl, { waitUntil: "networkidle" });

      await expect(page.getByTestId("runtime-pill")).toContainText("EDGE FALLBACK");
      await expect(page.getByTestId("u2a-crj-benchmark-card")).toBeVisible();
      const suiteNav = page.getByTestId("suite-nav-strip");
      await expect(suiteNav).toBeVisible();
      await expect(suiteNav.getByRole("link", { name: "ActGuard Console" })).toBeVisible();
      await expect(suiteNav.getByRole("link", { name: "VeriLedger Explorer" })).toBeVisible();
      await expect(suiteNav.getByRole("link", { name: "Chaos & Trace Bench" })).toBeVisible();
      await expect(suiteNav.getByRole("link", { name: "TurnBench RTC" })).toHaveAttribute(
        "aria-current",
        "page",
      );

      // Mobile design-system invariants: static obsidian bar & >= 40px control touch targets
      const mobileDesignCheck = await page.evaluate(() => {
        const obsidian = document.querySelector(".obsidian-bar");
        const controls = Array.from(
          document.querySelectorAll(
            ".btn, .obsidian-select, .suite-nav-link, .field-range, .snapshot-chip",
          ),
        );
        const minControlHeights = controls.map((el) => ({
          tag: el.tagName.toLowerCase(),
          cls: el.className,
          height: el.getBoundingClientRect().height,
        }));
        return {
          obsidianPosition: obsidian ? getComputedStyle(obsidian).position : null,
          minControlHeights,
        };
      });

      expect(mobileDesignCheck.obsidianPosition).toBe("static");
      expect(mobileDesignCheck.minControlHeights.length).toBeGreaterThan(0);
      for (const ctrl of mobileDesignCheck.minControlHeights) {
        expect(ctrl.height, `${ctrl.tag}.${ctrl.cls} height`).toBeGreaterThanOrEqual(40);
      }

      const mobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      const recordedCsp = await page.evaluate(
        () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
      );
      expect(mobileOverflow).toBe(false);
      expect(recordedCsp).toEqual([]);
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      await server.close();
    }
  });
});
