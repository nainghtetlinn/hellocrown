import { expect, type Page, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { createDb, type Database } from "../src/db";
import { candidates, events, titles } from "../src/db/schema";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function getTestDbUrl(): string {
  const url =
    process.env.TEST_DATABASE_URL?.trim() ||
    process.env.DATABASE_URL_UNPOOLED?.trim() ||
    process.env.DATABASE_URL?.trim();

  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL, DATABASE_URL_UNPOOLED, or DATABASE_URL must be set for Playwright E2E tests.",
    );
  }
  return url;
}

async function restoreFeaturedEvent(
  db: Database,
  previousFeaturedId: string | null,
) {
  await db
    .update(events)
    .set({ isFeatured: false })
    .where(eq(events.isFeatured, true));
  if (previousFeaturedId) {
    await db
      .update(events)
      .set({ isFeatured: true })
      .where(eq(events.id, previousFeaturedId));
  }
}

async function withFeaturedEventCleanup(
  fn: (ctx: {
    db: Database;
    setCreatedEventId: (id: string | null) => void;
  }) => Promise<void>,
) {
  const db = createDb(getTestDbUrl());
  let createdEventId: string | null = null;
  let previousFeaturedId: string | null = null;

  try {
    const [prev] = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.isFeatured, true))
      .limit(1);
    previousFeaturedId = prev?.id ?? null;

    await fn({
      db,
      setCreatedEventId(id) {
        createdEventId = id;
      },
    });
  } finally {
    if (createdEventId) {
      await db.delete(events).where(eq(events.id, createdEventId));
    }
    await restoreFeaturedEvent(db, previousFeaturedId);
    await db.$client.end?.();
  }
}

async function expectNoRemainingVotesOrTallyUi(page: Page) {
  const bodyText = await page.locator("main").innerText();
  expect(bodyText).not.toMatch(
    /remaining votes?|votes? left|ip limit|vote count/i,
  );
}

async function expectAlreadyVotedState(page: Page) {
  await expect(
    page.getByRole("heading", { name: /thank you for your vote/i }),
  ).toBeVisible();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expectNoRemainingVotesOrTallyUi(page);
}

async function startVotingViaDialog(adminPage: Page) {
  await adminPage.getByRole("button", { name: /^start voting$/i }).click();
  const dialog = adminPage.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /^start voting$/i }).click();
}

test.describe("HelloCrown smoke E2E", () => {
  test("Voter sees neutral closed state, submits a complete Vote once open with closing countdown, and sees already-voted state without countdown on reload", async ({
    browser,
  }) => {
    const suffix = Date.now();
    const eventName = `E2E Voter Smoke ${suffix}`;
    const context = await browser.newContext();
    const page = await context.newPage();

    try {
      await withFeaturedEventCleanup(async ({ db, setCreatedEventId }) => {
        await db
          .update(events)
          .set({ isFeatured: false })
          .where(eq(events.isFeatured, true));

        const now = Date.now();
        const [createdEvent] = await db
          .insert(events)
          .values({
            name: eventName,
            isFeatured: true,
            isOpen: false,
            endsAt: null,
          })
          .returning();
        setCreatedEventId(createdEvent.id);

        const [kingTitle, queenTitle] = await db
          .insert(titles)
          .values([
            {
              eventId: createdEvent.id,
              name: "King",
              gender: "male",
              sortOrder: 0,
            },
            {
              eventId: createdEvent.id,
              name: "Queen",
              gender: "female",
              sortOrder: 1,
            },
          ])
          .returning();

        await db.insert(candidates).values([
          {
            eventId: createdEvent.id,
            name: "Bob Candidate",
            rollNo: `E2E-M1-${suffix}`,
            gender: "male",
            photoKey: `e2e/${createdEvent.id}/bob.png`,
            photoUrl: `data:image/png;base64,${TINY_PNG.toString("base64")}`,
          },
          {
            eventId: createdEvent.id,
            name: "Charlie Candidate",
            rollNo: `E2E-M2-${suffix}`,
            gender: "male",
            photoKey: `e2e/${createdEvent.id}/charlie.png`,
            photoUrl: `data:image/png;base64,${TINY_PNG.toString("base64")}`,
          },
          {
            eventId: createdEvent.id,
            name: "Alice Candidate",
            rollNo: `E2E-F1-${suffix}`,
            gender: "female",
            photoKey: `e2e/${createdEvent.id}/alice.png`,
            photoUrl: `data:image/png;base64,${TINY_PNG.toString("base64")}`,
          },
        ]);

        // 1. Neutral closed state before Admin starts voting
        await page.goto("/");
        await expect(
          page.getByRole("heading", { name: eventName }),
        ).toBeVisible();
        await expect(
          page.getByText("Voting is currently closed. Check back soon."),
        ).toBeVisible();
        await expect(page.getByRole("timer")).toHaveCount(0);
        await expect(
          page.getByRole("button", { name: /submit vote/i }),
        ).toHaveCount(0);
        await expectNoRemainingVotesOrTallyUi(page);

        // 2. Open voting with a future end time and reload
        await db
          .update(events)
          .set({
            isOpen: true,
            endsAt: new Date(now + 60 * 60 * 1000),
          })
          .where(eq(events.id, createdEvent.id));

        await page.reload();
        await expect(page.getByRole("timer")).toContainText(
          /voting closes in/i,
        );

        const progressbar = page.getByRole("progressbar", {
          name: /vote selection progress/i,
        });
        await expect(progressbar).toHaveAttribute("aria-valuenow", "0");
        await expect(progressbar).toHaveAttribute("aria-valuemax", "2");
        await expect(page.getByText("0 / 2 titles selected")).toBeVisible();

        const submitButton = page.getByRole("button", {
          name: /submit vote/i,
        });
        await expect(submitButton).toBeDisabled();

        // Select King candidate via carousel dialog
        const kingSection = page.locator(
          `fieldset[data-title-id="${kingTitle.id}"]`,
        );
        await kingSection.getByRole("button").click();
        const kingDialog = page.getByRole("dialog");
        await expect(kingDialog).toBeVisible();
        while (
          (await kingDialog
            .locator('article[data-active="true"]')
            .textContent()
            .then((text) => text?.includes("Bob Candidate") ?? false)) === false
        ) {
          await kingDialog
            .getByRole("button", { name: /next candidate/i })
            .click();
        }
        await kingDialog.getByRole("button", { name: /^select$/i }).click();
        await expect(kingDialog).toBeHidden();
        await expect(kingSection).toContainText("Bob Candidate");
        await expect(progressbar).toHaveAttribute("aria-valuenow", "1");
        await expect(page.getByText("1 / 2 titles selected")).toBeVisible();
        await expect(submitButton).toBeDisabled();

        // Remove King selection back to empty, then choose Bob again
        await kingSection
          .getByRole("button", { name: /remove king selection/i })
          .click();
        await expect(kingSection).toContainText("Select candidate");
        await expect(progressbar).toHaveAttribute("aria-valuenow", "0");
        await kingSection.getByRole("button").click();
        await expect(kingDialog).toBeVisible();
        while (
          (await kingDialog
            .locator('article[data-active="true"]')
            .textContent()
            .then((text) => text?.includes("Bob Candidate") ?? false)) === false
        ) {
          await kingDialog
            .getByRole("button", { name: /next candidate/i })
            .click();
        }
        await kingDialog.getByRole("button", { name: /^select$/i }).click();
        await expect(kingDialog).toBeHidden();
        await expect(kingSection).toContainText("Bob Candidate");

        // Select Queen candidate via single-candidate dialog (no arrows)
        const queenSection = page.locator(
          `fieldset[data-title-id="${queenTitle.id}"]`,
        );
        await queenSection.getByRole("button").click();
        const queenDialog = page.getByRole("dialog");
        await expect(queenDialog).toBeVisible();
        await expect(
          queenDialog.getByRole("button", { name: /next candidate/i }),
        ).toHaveCount(0);
        await expect(queenDialog).toContainText("Alice Candidate");
        await queenDialog.getByRole("button", { name: /^select$/i }).click();
        await expect(queenDialog).toBeHidden();
        await expect(queenSection).toContainText("Alice Candidate");
        await expect(progressbar).toHaveAttribute("aria-valuenow", "2");
        await expect(page.getByText("2 / 2 titles selected")).toBeVisible();
        await expect(submitButton).toBeEnabled();

        // Submit vote -> confirmation with countdown hidden
        await submitButton.click();
        await expectAlreadyVotedState(page);

        // Reload -> persists already-voted state, countdown hidden, no remaining-votes UI
        await page.reload();
        await expectAlreadyVotedState(page);
      });
    } finally {
      await context.close();
    }
  });

  test("Stale Voter tab sees refresh prompt and loads updated roster after a pause-to-edit cycle", async ({
    browser,
  }) => {
    const suffix = Date.now();
    const eventName = `E2E Stale Voter ${suffix}`;
    const context = await browser.newContext();
    const page = await context.newPage();

    try {
      await withFeaturedEventCleanup(async ({ db, setCreatedEventId }) => {
        await db
          .update(events)
          .set({ isFeatured: false })
          .where(eq(events.isFeatured, true));

        const [createdEvent] = await db
          .insert(events)
          .values({
            name: eventName,
            isFeatured: true,
            isOpen: true,
          })
          .returning();
        setCreatedEventId(createdEvent.id);

        const [kingTitle, queenTitle] = await db
          .insert(titles)
          .values([
            {
              eventId: createdEvent.id,
              name: "King",
              gender: "male",
              sortOrder: 0,
            },
            {
              eventId: createdEvent.id,
              name: "Queen",
              gender: "female",
              sortOrder: 1,
            },
          ])
          .returning();

        const [bobStale] = await db
          .insert(candidates)
          .values([
            {
              eventId: createdEvent.id,
              name: "Bob Stale",
              rollNo: `E2E-SM1-${suffix}`,
              gender: "male",
              photoKey: `e2e/${createdEvent.id}/bob.png`,
              photoUrl: `data:image/png;base64,${TINY_PNG.toString("base64")}`,
            },
            {
              eventId: createdEvent.id,
              name: "Charlie Stale",
              rollNo: `E2E-SM2-${suffix}`,
              gender: "male",
              photoKey: `e2e/${createdEvent.id}/charlie.png`,
              photoUrl: `data:image/png;base64,${TINY_PNG.toString("base64")}`,
            },
            {
              eventId: createdEvent.id,
              name: "Alice Stale",
              rollNo: `E2E-SF1-${suffix}`,
              gender: "female",
              photoKey: `e2e/${createdEvent.id}/alice.png`,
              photoUrl: `data:image/png;base64,${TINY_PNG.toString("base64")}`,
            },
          ])
          .returning();

        async function pickCandidateFromDialog(
          titleId: string,
          candidateName: string,
        ) {
          const section = page.locator(`fieldset[data-title-id="${titleId}"]`);
          await section.getByRole("button").first().click();
          const dialog = page.getByRole("dialog");
          await expect(dialog).toBeVisible();
          while (
            (await dialog
              .locator('article[data-active="true"]')
              .textContent()
              .then((text) => text?.includes(candidateName) ?? false)) === false
          ) {
            await dialog
              .getByRole("button", { name: /next candidate/i })
              .click();
          }
          await dialog.getByRole("button", { name: /^select$/i }).click();
          await expect(dialog).toBeHidden();
          await expect(section).toContainText(candidateName);
        }

        // Voter loads the initial open roster and selects every Title
        await page.goto("/");
        await pickCandidateFromDialog(kingTitle.id, "Bob Stale");
        await pickCandidateFromDialog(queenTitle.id, "Alice Stale");

        // Admin pauses voting, deletes Bob, adds a new Title, and reopens while Voter tab stays open
        await db
          .update(events)
          .set({ isOpen: false, endsAt: null })
          .where(eq(events.id, createdEvent.id));
        await db.delete(candidates).where(eq(candidates.id, bobStale.id));
        const [mrPopularTitle] = await db
          .insert(titles)
          .values({
            eventId: createdEvent.id,
            name: "Mr. Popular",
            gender: "male",
            sortOrder: 2,
          })
          .returning();
        await db
          .update(events)
          .set({ isOpen: true })
          .where(eq(events.id, createdEvent.id));

        // Submitting stale Vote shows refresh prompt, refreshes the roster, and prunes deleted selection
        await page.getByRole("button", { name: /submit vote/i }).click();
        await expect(
          page.getByText(
            /candidate or title list has changed.*refresh and review/i,
          ),
        ).toBeVisible();
        await expect(
          page.locator(`fieldset[data-title-id="${mrPopularTitle.id}"]`),
        ).toBeVisible();
        await expect(
          page.locator(`fieldset[data-title-id="${kingTitle.id}"]`),
        ).not.toContainText("Bob Stale");
        await expect(
          page.locator(`fieldset[data-title-id="${kingTitle.id}"]`),
        ).toContainText("Select candidate");
        await expect(page.getByText("1 / 3 titles selected")).toBeVisible();
        await expect(
          page.getByRole("button", { name: /submit vote/i }),
        ).toBeDisabled();

        // Completing the updated Vote succeeds cleanly
        await pickCandidateFromDialog(kingTitle.id, "Charlie Stale");
        await pickCandidateFromDialog(mrPopularTitle.id, "Charlie Stale");
        await page.getByRole("button", { name: /submit vote/i }).click();
        await expectAlreadyVotedState(page);
      });
    } finally {
      await context.close();
    }
  });

  test("Admin signs in, creates an Event with preset and custom Titles, uploads Candidate photos, starts voting via dialog, verifies live private counts, runs pause-to-edit, and deletes the Event", async ({
    browser,
  }) => {
    const adminEmail = process.env.E2E_ADMIN_EMAIL?.trim();
    const adminPassword = process.env.E2E_ADMIN_PASSWORD?.trim();
    test.skip(
      !adminEmail || !adminPassword,
      "Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run the Admin E2E smoke test.",
    );

    const suffix = Date.now();
    const eventName = `E2E Admin Smoke ${suffix}`;
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();

    try {
      await withFeaturedEventCleanup(async ({ setCreatedEventId }) => {
        // 1. Sign in as Admin
        await adminPage.goto("/admin/login");
        await adminPage.getByLabel("Email").fill(adminEmail!);
        await adminPage.getByLabel("Password").fill(adminPassword!);
        await adminPage.getByRole("button", { name: /sign in/i }).click();
        await expect(adminPage).toHaveURL(/\/admin$/);
        await expect(
          adminPage.getByRole("heading", { name: "Events" }),
        ).toBeVisible();

        // 2. Navigate to /admin/create and create Event with preset (King, Queen) + custom (Best Smile) Titles
        await adminPage
          .getByRole("link", { name: /create event/i })
          .first()
          .click();
        await expect(adminPage).toHaveURL(/\/admin\/create$/);
        await expect(adminPage.getByText(/voting schedule/i)).toHaveCount(0);
        await adminPage.getByLabel("Event name").fill(eventName);
        await adminPage.getByLabel(/King/).check();
        await adminPage.getByLabel(/Queen/).check();
        await adminPage.getByLabel("Custom title name").fill("Best Smile");
        await adminPage.getByRole("button", { name: /add custom/i }).click();
        await expect(adminPage.getByText("Best Smile")).toBeVisible();
        await adminPage.getByRole("button", { name: /create event/i }).click();

        // Redirects straight to Event detail page
        await expect(adminPage).toHaveURL(/\/admin\/events\/[0-9a-f-]+$/i);
        const match = adminPage.url().match(/\/admin\/events\/([0-9a-f-]+)$/i);
        setCreatedEventId(match?.[1] ?? null);

        // Temporarily mark as Featured so a Voter can submit a live Vote
        await adminPage
          .getByRole("switch", { name: /set as featured event/i })
          .click();
        await expect(
          adminPage.getByRole("switch", { name: /featured event/i }),
        ).toHaveAttribute("aria-checked", "true");

        // 3. Upload Candidate photos (one Male, one Female)
        await adminPage.getByRole("button", { name: /add candidate/i }).click();
        const addBobDialog = adminPage.getByRole("dialog");
        await addBobDialog.locator("#new-candidate-name").fill("Bob Photo");
        await addBobDialog
          .locator("#new-candidate-roll-no")
          .fill(`E2E-M-${suffix}`);
        await addBobDialog.locator("#new-candidate-photo").setInputFiles({
          name: "bob.png",
          mimeType: "image/png",
          buffer: TINY_PNG,
        });
        await addBobDialog
          .getByRole("button", { name: /add candidate/i })
          .click();
        await expect(adminPage.getByText("Bob Photo").first()).toBeVisible();

        await adminPage.getByRole("button", { name: /add candidate/i }).click();
        const addAliceDialog = adminPage.getByRole("dialog");
        await addAliceDialog.locator("#new-candidate-name").fill("Alice Photo");
        await addAliceDialog
          .locator("#new-candidate-roll-no")
          .fill(`E2E-F-${suffix}`);
        await addAliceDialog
          .locator("#new-candidate-gender")
          .selectOption("female");
        await addAliceDialog.locator("#new-candidate-photo").setInputFiles({
          name: "alice.png",
          mimeType: "image/png",
          buffer: TINY_PNG,
        });
        await addAliceDialog
          .getByRole("button", { name: /add candidate/i })
          .click();
        await expect(adminPage.getByText("Alice Photo").first()).toBeVisible();

        // 4. Start voting via Start Voting dialog and verify roster locks
        await startVotingViaDialog(adminPage);
        await expect(
          adminPage.getByText(
            "Voting is currently open. Close voting to edit Candidates and Titles.",
          ),
        ).toBeVisible();
        await expect(adminPage.getByTestId("total-votes")).toHaveText("0");

        // 5. Cast a live Vote as an unauthenticated Voter in a separate context
        const voterContext = await browser.newContext();
        const voterPage = await voterContext.newPage();
        try {
          await voterPage.goto("/");
          await expect(
            voterPage.getByRole("heading", { name: eventName }),
          ).toBeVisible();

          for (const titleName of ["King", "Best Smile"]) {
            const fieldset = voterPage.locator("fieldset", {
              hasText: titleName,
            });
            await fieldset.getByText("Bob Photo").click();
          }
          await voterPage
            .locator("fieldset", { hasText: "Queen" })
            .getByText("Alice Photo")
            .click();

          await voterPage.getByRole("button", { name: /submit vote/i }).click();
          await expectAlreadyVotedState(voterPage);
        } finally {
          await voterContext.close();
        }

        // 6. Refresh private results and verify visible independent tallies per Title
        await adminPage
          .getByRole("button", { name: /refresh results/i })
          .click();
        await expect(adminPage.getByTestId("total-votes")).toHaveText("1");

        for (const [titleName, expectedWinner] of [
          ["King", "Bob Photo"],
          ["Best Smile", "Bob Photo"],
          ["Queen", "Alice Photo"],
        ] as const) {
          const titleSection = adminPage.locator("section", {
            has: adminPage.getByRole("heading", {
              name: titleName,
              exact: true,
            }),
          });
          const winnerRow = titleSection.locator("li", {
            hasText: expectedWinner,
          });
          await expect(winnerRow).toContainText("#1");
          await expect(winnerRow).toContainText(/\b1\s*vote\b/i);
        }

        // 7. Pause-to-edit lifecycle: open a stale Voter tab first, then close, edit, and reopen
        const staleVoterContext = await browser.newContext();
        const staleVoterPage = await staleVoterContext.newPage();
        try {
          await staleVoterPage.goto("/");
          for (const titleName of ["King", "Best Smile"]) {
            await staleVoterPage
              .locator("fieldset", { hasText: titleName })
              .getByText("Bob Photo")
              .click();
          }
          await staleVoterPage
            .locator("fieldset", { hasText: "Queen" })
            .getByText("Alice Photo")
            .click();

          // Close voting immediately to unlock roster
          await adminPage
            .getByRole("button", { name: /^close voting$/i })
            .click();
          await expect(
            adminPage.getByText(
              "Voting is currently open. Close voting to edit Candidates and Titles.",
            ),
          ).toHaveCount(0);

          // Verify gender selector is disabled for voted Title while renaming succeeds
          const kingRow = adminPage.locator("li", { hasText: "King" });
          await kingRow
            .getByRole("button", { name: /actions for king/i })
            .click();
          await adminPage.getByRole("menuitem", { name: /^rename$/i }).click();
          const editTitleDialog = adminPage.getByRole("dialog");
          await expect(
            editTitleDialog.locator("#edit-title-gender"),
          ).toBeDisabled();
          await expect(
            editTitleDialog.getByText(
              "Gender cannot be changed after votes have been recorded.",
            ),
          ).toBeVisible();
          await editTitleDialog
            .locator("#edit-title-name")
            .fill("King Renamed");
          await editTitleDialog
            .getByRole("button", { name: /save changes/i })
            .click();
          await expect(
            adminPage.locator("li", { hasText: "King Renamed" }),
          ).toBeVisible();

          // Verify gender selector is disabled for voted Candidate while name edit succeeds
          const bobCard = adminPage.locator("article", {
            hasText: "Bob Photo",
          });
          await bobCard
            .getByRole("button", { name: /actions for bob photo/i })
            .click();
          await adminPage.getByRole("menuitem", { name: /^edit$/i }).click();
          const editCandidateDialog = adminPage.getByRole("dialog");
          await expect(
            editCandidateDialog.locator("#edit-candidate-gender"),
          ).toBeDisabled();
          await expect(
            editCandidateDialog.getByText(
              "Gender cannot be changed after votes have been recorded.",
            ),
          ).toBeVisible();
          await editCandidateDialog
            .locator("#edit-candidate-name")
            .fill("Bob Renamed");
          await editCandidateDialog
            .getByRole("button", { name: /save changes/i })
            .click();
          await expect(
            adminPage.locator("article", { hasText: "Bob Renamed" }).first(),
          ).toBeVisible();

          // Add a new Title while closed
          await adminPage.getByRole("button", { name: /add title/i }).click();
          const addTitleDialog = adminPage.getByRole("dialog");
          await addTitleDialog.locator("#new-title-name").fill("Prince");
          await addTitleDialog
            .getByRole("button", { name: /add title/i })
            .click();
          await expect(
            adminPage.locator("li", { hasText: "Prince" }),
          ).toBeVisible();

          // Delete a voted Title and verify exact vote-loss warning count
          const bestSmileRow = adminPage.locator("li", {
            hasText: "Best Smile",
          });
          await bestSmileRow
            .getByRole("button", { name: /actions for best smile/i })
            .click();
          await adminPage.getByRole("menuitem", { name: /^delete$/i }).click();
          const deleteTitleDialog = adminPage.getByRole("dialog");
          await expect(
            deleteTitleDialog.getByText(
              "1 vote(s) will be permanently deleted.",
            ),
          ).toBeVisible();
          await deleteTitleDialog
            .getByRole("button", { name: /^delete$/i })
            .click();
          await expect(
            adminPage.locator("li", { hasText: "Best Smile" }),
          ).toHaveCount(0);

          // Reopen voting via Start Voting dialog and confirm the stale Voter tab receives the refresh prompt and updated roster
          await startVotingViaDialog(adminPage);
          await expect(
            adminPage.getByText(
              "Voting is currently open. Close voting to edit Candidates and Titles.",
            ),
          ).toBeVisible();

          await staleVoterPage
            .getByRole("button", { name: /submit vote/i })
            .click();
          await expect(
            staleVoterPage.getByText(
              /candidate or title list has changed.*refresh and review/i,
            ),
          ).toBeVisible();
          await expect(
            staleVoterPage.locator("fieldset", { hasText: "Prince" }),
          ).toBeVisible();
          await expect(
            staleVoterPage.locator("fieldset", { hasText: "King Renamed" }),
          ).toBeVisible();
          await expect(
            staleVoterPage.locator("fieldset", { hasText: "Best Smile" }),
          ).toHaveCount(0);
          await expect(
            staleVoterPage.getByText("Bob Renamed").first(),
          ).toBeVisible();
        } finally {
          await staleVoterContext.close();
        }

        // 8. Permanently delete the Event from /admin/events/[id]
        await adminPage
          .getByRole("button", { name: /^delete$/i })
          .first()
          .click();
        const dialog = adminPage.getByRole("dialog");
        await expect(dialog).toBeVisible();
        await dialog
          .getByRole("button", { name: /permanently delete/i })
          .click();
        await expect(adminPage).toHaveURL(/\/admin$/);
        await expect(
          adminPage.getByRole("heading", { name: eventName }),
        ).toHaveCount(0);
        setCreatedEventId(null);
      });
    } finally {
      await adminContext.close();
    }
  });
});
