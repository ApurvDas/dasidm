import { test, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';

test.describe.configure({ mode: 'parallel' });
const row = (page, id) => page.locator('[data-row="' + id + '"]');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const open = async (page, query = '') => {
  await page.goto('/?chrome&' + query);
  await expect(page.locator('.shell')).toHaveClass(/ready/);
};
test.beforeEach(({ page }) => page.on('pageerror', error => { throw error; }));

test('switching from Torrents leaves one sidebar item highlighted', async ({ page }) => {
  await open(page);
  const rail = page.locator('.rail');
  const torrents = rail.locator('.torrents');
  const settings = rail.getByRole('button', { name: 'Settings', exact: true });
  const highlighted = rail.locator('.tab[aria-pressed="true"]');
  await torrents.click();
  await expect(highlighted).toHaveClass(/torrents/);
  await settings.click();
  await expect(settings).toHaveAttribute('aria-pressed', 'true');
  await expect(highlighted).toHaveCount(0);
  await settings.click();
  await expect(highlighted).toHaveClass(/torrents/);

  await rail.locator('.active').click();
  await expect(highlighted).toHaveCount(1);
  await expect(highlighted).toHaveClass(/active/);
  await expect(page.getByLabel('File type', { exact: true })).toHaveValue('all');
  await expect(row(page, 'a2')).toBeVisible();

  // Picking a file type explicitly in the queue still combines with a status.
  await page.getByLabel('File type', { exact: true }).selectOption('torrents');
  await expect(highlighted).toHaveCount(1);
  await expect(highlighted).toHaveClass(/active/);
  await torrents.click();
  await expect(highlighted).toHaveClass(/torrents/);
  await torrents.click();
  await expect(highlighted).toHaveClass(/all/);
});

test('live parts advance with native transitions and respect reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, 'select=a2&parts');
  const fill = page.locator('.parts .row .fill').first();
  await expect(fill).toBeVisible();
  await expect(fill).toHaveCSS('transition-property', 'width');
  await expect(fill).toHaveCSS('transition-duration', '0.26s');
  const start = await fill.evaluate(node => node.style.width);
  await expect.poll(() => fill.evaluate(node => node.style.width)).not.toBe(start);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(fill).toHaveCSS('transition-duration', '0s');
});

test('live file snapshots preserve pending torrent checkbox edits', async ({ page }) => {
  await open(page, 'select=t1&parts');
  const file = page.locator('.tree input[type=checkbox]').last();
  await expect(file).toBeVisible();
  const checked = await file.isChecked();
  await file.click();
  await expect(button(page, 'Save choice')).toBeEnabled();
  await page.waitForTimeout(2300); // Let the live two-second file refresh arrive.
  await expect(file).toBeChecked({ checked: !checked });
  await expect(button(page, 'Save choice')).toBeEnabled();
});

test('startup, tour, theme and sound preferences', async ({page}) => {
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  await open(page, 'welcome&startup');
  await button(page, 'Skip DasIDM startup').press('Enter');
  await page.clock.resume();
  for (let i = 0; i < 3; ++i) await button(page, 'Next').click();
  await button(page, 'Start using DasIDM').click();
  const sound = page.locator('.sound');
  const before = await sound.getAttribute('aria-pressed');
  await sound.click();
  await page.getByLabel('Theme', {exact: true}).selectOption('Mixed');
  await open(page);
  await expect(sound).not.toHaveAttribute('aria-pressed', before);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'mixed');
});

test('filters, search, sorting, selection and parts', async ({page}) => {
  await open(page);
  await page.locator('.rail .torrents').click();
  await expect(page.locator('[data-row]')).toHaveCount(2);
  await page.locator('.rail .all').click();
  await page.getByLabel('File type', {exact: true}).selectOption('discs');
  await expect(page.locator('[data-row]')).toHaveCount(2);
  await button(page, 'Sort by File').click();
  await expect(page.locator('[data-row]').first()).toHaveAttribute('data-row','b2');
  await page.keyboard.press('Control+f');
  await page.keyboard.type('ubuntu');
  await expect(page.locator('[data-row]')).toHaveCount(1);
  await row(page, 'a2').locator('.pick').click();
  await page.keyboard.press('p');
  await expect(page.locator('.parts .row')).toHaveCount(8);
  await expect(page.locator('.parts .no')).toHaveText(['#01','#02','#03','#04','#05','#06','#07','#08']);
  await page.keyboard.press('Escape');
  await button(page, 'File details').click();
  await expect(page.locator('.pass')).toContainText('ubuntu');
  await page.keyboard.press('Escape');
  await expect(page.locator('.dock')).toBeVisible();
});

test('pause, resume, retry, bulk controls and removal confirmation', async ({page}) => {
  await open(page,'select=a2');
  await row(page,'a2').locator('.tools button').first().click();
  await expect(row(page,'a2')).toHaveClass(/paused/);
  await button(page,'Resume').click();
  await expect(row(page,'a2')).toHaveClass(/queued/);
  await row(page,'b3').locator('.tools button').first().click();
  await expect(row(page,'b3')).toHaveClass(/queued/);
  await button(page,'Pause all').click();
  await button(page,'Resume all').click();
  await expect(button(page,'Pause all')).toBeVisible();
  await row(page,'a2').locator('.pick').click({button:'right'});
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await button(page,'Remove').click();
  await page.keyboard.press('Escape');
  await expect(row(page,'a2')).toBeVisible();
  await button(page,'Remove').click();
  await page.getByRole('alertdialog').getByRole('button',{name:'Remove'}).click();
  await expect(row(page,'a2')).toHaveCount(0);
});

test('force start is available in the row menu and selected download controls', async ({ page }) => {
  await open(page, 'select=b2');
  const queued = row(page, 'b2');
  await expect(queued).toHaveClass(/queued/);
  await queued.locator('.pick').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Force start', exact: true }).click();
  await expect(queued).toHaveClass(/downloading/);
  await expect(row(page, 'a2')).toHaveClass(/downloading/);
  await expect(button(page, 'Force start')).toHaveCount(0);
  await page.locator('.dock').getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(queued).toHaveClass(/paused/);
  await page.locator('.dock').getByRole('button', { name: 'Force start', exact: true }).click();
  await expect(queued).toHaveClass(/downloading/);
  await row(page, 'b1').locator('.pick').click();
  await button(page, 'File details').click();
  await button(page, 'Force start').click();
  await expect(button(page, 'Force start')).toHaveCount(0);
});

test('queued Firefox handoffs, browse and keyboard add paused', async ({page}) => {
  await open(page, 'firefox=2');
  await expect(page.locator('#add-url')).toHaveValue(/part1/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#add-url')).toHaveValue(/part2/);
  await page.getByRole('button',{name:/Browse/}).click();
  await expect(page.locator('#add-folder')).toHaveValue(/Media/);
  await button(page,'Add paused').press('Enter');
  await expect(page.locator('.dock')).toContainText('part2');
  await expect(button(page,'Resume')).toBeVisible();
  await page.keyboard.press('Control+n');
  await page.locator('#add-url').fill('https://example.org/test.zip');
  await expect(page.locator('.probe')).toContainText('734 MB');
  await page.locator('#add-url').press('Enter');
  await expect(page.locator('.dock')).toContainText('test.zip');
});

test('torrent picker and editable files', async ({page}) => {
  await open(page,'add');
  await page.getByRole('button',{name:/Open .torrent/}).click();
  await page.getByLabel('All files').uncheck();
  await expect(button(page,'Add paused')).toBeDisabled();
  await page.getByLabel('All files').check();
  await button(page,'Add paused').click();
  await button(page,'Open torrent').click();
  await page.locator('.tree input[type=checkbox]').last().click();
  await button(page,'Save choice').click();
  await expect(page.getByRole('status')).toContainText('saved');
});

test('recheck button stays available across torrent tabs and reports progress', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 580 });
  await open(page, 'select=t1&parts');
  const recheck = button(page, 'Recheck files');
  await expect(recheck).toBeVisible();
  await page.getByRole('tab', { name: /Pieces/ }).click();
  await recheck.click();
  await expect(button(page, 'Checking files…')).toBeDisabled();
  await expect(page.getByRole('status')).toContainText('Torrent file check started');
  await expect(recheck).toBeEnabled();
});

test('torrent matrix, tracker controls and pieces', async ({page}) => {
  await open(page,'select=t1&parts');
  await expect(page.locator('.matrix i')).toHaveCount(96);
  await page.getByRole('tab',{name:/Trackers/}).click();
  await page.getByLabel('Add tracker addresses').fill('https://test.example/announce');
  await button(page,'Add').click();
  await button(page,'Edit https://test.example/announce').click();
  const editor = page.getByLabel('Edit tracker address');
  await editor.fill('https://test.example/new');
  await editor.press('Enter');
  await button(page,'Remove https://test.example/new').click();
  await expect(page.getByText('https://test.example/new')).toHaveCount(0);
  await button(page,'Find more peers').click();
  await expect(page.getByRole('status')).toContainText('3 public trackers');
  await button(page,'Ask all now').click();
  await page.getByRole('tab',{name:/Pieces/}).click();
  await expect(page.locator('.pieces')).toContainText('verified');
});

test('video, sound only and local conversion', async ({page}) => {
  await open(page,'add');
  await page.locator('#add-url').fill('https://www.youtube.com/watch?v=example');
  await page.getByRole('tab',{name:'Sound only'}).click();
  await expect(page.getByRole('radio',{checked:true}).first()).toBeVisible();
  await button(page,'Add paused').click();
  await expect(page.locator('.dock')).toBeVisible();
  await open(page, 'convert');
  await page.locator('.foot button.primary').click();
  await expect(page.locator('.dock')).toContainText('Local conversion');
});

test('settings, tracker switch, browser repair and save', async ({page}) => {
  await open(page);
  await button(page,'Settings').click();
  const refresh = page.getByLabel(/Refresh public trackers/);
  await refresh.uncheck();
  await button(page,'Repair').click();
  await expect(page.getByRole('status')).toContainText('Firefox');
  await button(page,'Save').click();
  await button(page,'Settings').click();
  await expect(refresh).not.toBeChecked();
});

test('virtual scrolling and keyboard actions at minimum size', async ({page}) => {
  await page.setViewportSize({width:920,height:580});
  await open(page);
  await page.locator('.rail .done').click();
  await page.locator('.viewport').focus();
  for (let i = 0; i < 11; i++) await page.keyboard.press('ArrowDown');
  await expect(page.locator('.tr.sel')).toBeInViewport();
  await page.keyboard.press('Shift+F10');
  await expect(page.getByRole('menuitem',{name:/Show in folder/})).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Delete');
  await button(page,'Remove from list only').click();
  await expect(page.locator('.rail .done b')).toHaveText('10');
  await page.keyboard.press('Control+f');
  await page.keyboard.type('no-match-012345');
  await button(page,'Clear filters').click();
  await expect(page.locator('.rail .all')).toHaveAttribute('aria-pressed','true');
  await page.getByLabel('Sort downloads').selectOption('added');
  await button(page,'Reverse sort').click();
  await expect(page.locator('.direction svg')).toBeVisible();
});

test('offline state and network recovery', async ({page,context}) => {
  await open(page);
  await context.setOffline(true);
  await expect(page.locator('.network')).toHaveText('Offline');
  await context.setOffline(false);
  await expect(page.locator('.network')).toHaveText('Connected');
});

test('magnet preview and clipboard URL prefilling', async ({page}) => {
  await open(page,'clip=https://example.org/demo.zip');
  await page.keyboard.press('Control+n');
  await expect(page.locator('#add-url')).toHaveValue('https://example.org/demo.zip');
  await page.locator('#add-url').fill('magnet:?xt=urn:btih:1234567890123456789012345678901234567890');
  await expect(page.getByLabel('All files')).toBeChecked();
  await button(page,'Add paused').click();
  await expect(button(page,'Open torrent')).toBeVisible();
});

for (const [width,height] of [[920,580],[1280,820],[1680,1050]]) {
  test('controls fit at ' + width, async ({page}) => {
    await page.setViewportSize({width,height});
    for (const [query,selector] of [['select=a2','.dock'], ['select=t1&parts','.addbar'], ['firefox','.sheet'], ['select=a2&parts','.parts']]) {
      await open(page,query);
      if (query.includes('t1')) await page.getByRole('tab',{name:/Trackers/}).click();
      const panel = page.locator(selector);
      await expect(panel).toBeVisible();
      const r = await panel.boundingBox();
      expect(r.y + r.height).toBeLessThanOrEqual(height);
      expect(r.x + r.width).toBeLessThanOrEqual(width);
      expect(await page.locator('.bar,.dock,.rail,.addbar,.sheet,.tabbar,.thead,.parts header').evaluateAll(
        els => els.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className))).toEqual([]);
    }
  });
}

for (const [screen, query, action] of [
  ['downloads','select=a2'],['light','select=a2','Light'],['mixed','select=a2','Mixed'],
  ['add','firefox'],['files','select=t1&parts'],['parts','select=a2&parts'],
  ['trackers','select=t1&parts','Trackers'],['settings','','Settings'],['details','select=a2','File details'],
  ['convert','convert'],
]) {
  test('automated accessibility scan of ' + screen, async ({page}) => {
    await open(page,query);
    if (action === 'Light' || action === 'Mixed') await page.getByLabel('Theme',{exact:true}).selectOption(action);
    else if (action === 'Trackers') await page.getByRole('tab',{name:/Trackers/}).click();
    else if (action) await button(page,action).click();
    const result = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
    expect(result.violations.map(v => [v.id,v.nodes[0].target,v.nodes[0].failureSummary])).toEqual([]);
  });
}
