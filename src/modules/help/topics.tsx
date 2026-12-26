import type { ComponentChildren, FunctionComponent } from 'preact';
import { href } from '../../core/router';
import shots from './shots.json';

/**
 * The How-to guide, one topic per page, in the order a new student needs them. Names of
 * buttons and pages are copied from the app; when a label changes there, change it here.
 * Pictures are made by `npm run help:shots` (tools/make-help-screenshots.mjs), which also
 * writes shots.json; tests/unit/help.test.ts checks that every <Shot> has its picture.
 */

export interface Topic {
  /** The address: #/help/<slug>. */
  slug: string;
  title: string;
  /** One line for the contents page. */
  summary: string;
  Body: FunctionComponent;
}

interface ShotFile {
  file: string;
  width: number;
  height: number;
}
const SHOTS: Readonly<Record<string, ShotFile | undefined>> = shots;

/** A screenshot from public/help/, with its caption. */
function Shot({ name, alt, caption }: { name: string; alt: string; caption: string }) {
  const shot = SHOTS[name];
  if (!shot) return null;
  return (
    <figure class="help-shot">
      <img
        src={`./${shot.file}`}
        width={shot.width}
        height={shot.height}
        alt={alt}
        loading="lazy"
        decoding="async"
      />
      <figcaption class="ink-small ink-muted">{caption}</figcaption>
    </figure>
  );
}

/** A link to a page of the app. */
function To({ path, children }: { path: string; children: ComponentChildren }) {
  return <a href={href(path)}>{children}</a>;
}

/** The name of a button, field, or setting, as the app shows it. */
function Ui({ children }: { children: ComponentChildren }) {
  return <strong class="help-ui">{children}</strong>;
}

function GettingStarted() {
  return (
    <>
      <p>
        Shuijiao (水餃) is a flashcard app for learning Mandarin. You add words and sentences from class, and
        it shows you each card again when it's due: soon for the ones you find hard, and after a longer gap
        for the ones you know well.
      </p>
      <Shot
        name="start-study"
        alt="The Study page, with the number of cards to study today and the Study now button."
        caption="The Study page. The big number is how many cards are waiting for you today."
      />

      <h2 class="ink-heading">Your cards stay on this device</h2>
      <p>
        There's no account and no sign-in. Your cards are saved in this browser, on this device, and aren't
        sent anywhere. That also means there's no other copy: if the browser's data is cleared or you lose the
        device, your cards go with it unless you've downloaded a backup. The{' '}
        <To path="/help/backup-and-share">backups topic</To> shows how.
      </p>

      <h2 class="ink-heading">Install it as an app</h2>
      <p>
        Shuijiao runs in your web browser. Installing it puts it on your home screen or dock, opens it in its
        own window, and makes the browser less likely to clear your cards.
      </p>
      <ul>
        <li>
          iPhone or iPad: in Safari, tap the Share button, then <Ui>Add to Home Screen</Ui>.
        </li>
        <li>
          Mac with Safari: in the menu bar, choose <Ui>File → Add to Dock</Ui>.
        </li>
        <li>
          Android, or Chrome and Edge on a computer: open the browser's menu and look for the option to
          install the app or add it to your home screen. The wording depends on the browser.
        </li>
      </ul>
      <p>
        On Apple devices this matters most. Safari deletes a website's data if you don't open it for 7 days,
        but apps on your Home Screen or Dock are kept. If you've already added cards in Safari, download a
        backup first, then import it in the installed app.
      </p>

      <h2 class="ink-heading">Finding your way around</h2>
      <p>
        The menu at the top has Study, Add, Cards, Listen, Resources, How to, and Settings. On phones and
        smaller windows it shows only their icons. The rest of this guide goes through them in the order
        you'll probably need them, starting with adding your first cards.
      </p>
    </>
  );
}

function AddingCards() {
  return (
    <>
      <ol class="help-steps">
        <li>
          Open the <To path="/add">Add page</To>.
        </li>
        <li>
          Under <Ui>Word or sentence in Chinese</Ui>, type what you want to learn. Traditional or simplified
          characters both work.
        </li>
        <li>
          Press <Ui>Fill in details</Ui>. Shuijiao fills in the other script, the pinyin, and the meaning, and
          marks each of those fields <Ui>auto-filled</Ui>. For some words it also puts the measure word in the
          notes.
        </li>
        <li>
          Check each field and fix anything that's wrong. Tick <Ui>Looks right</Ui> next to each one, or tick{' '}
          <Ui>All fields look right</Ui> to tick them all at once.
        </li>
        <li>
          Choose a deck, add tags if you want them, and press <Ui>Save card</Ui>. The page is then ready for
          the next card.
        </li>
      </ol>
      <Shot
        name="add-check"
        alt="The Add page after Fill in details: traditional, simplified, pinyin, and meaning fields, each with a Looks right box."
        caption="Checking a card before you save it. Each field has its own Looks right box."
      />

      <h2 class="ink-heading">Words and sentences</h2>
      <p>
        Shuijiao guesses whether you typed a word or a sentence, and you can change it with the <Ui>Word</Ui>{' '}
        and <Ui>Sentence</Ui> buttons. The difference:
      </p>
      <ul>
        <li>
          A word gets its pinyin word by word (yínháng), large characters on the flashcard, and a meaning from
          the dictionary.
        </li>
        <li>
          A sentence gets its pinyin as a sentence (Wǒmen qù yínháng.) and smaller characters so it fits on
          the card. You write the meaning yourself. Open <Ui>Word-by-word dictionary hints</Ui> under the
          meaning to see what each word means.
        </li>
      </ul>

      <h2 class="ink-heading">When a field needs a closer look</h2>
      <ul>
        <li>
          Some simplified characters stand for more than one traditional character. When that happens, the
          choices appear under <Ui>Traditional</Ui>, each with its meaning. Tap the right one.
        </li>
        <li>
          <Ui>Other options</Ui> under the pinyin or the meaning lists other readings and meanings from the
          dictionary. Tap one to use it.
        </li>
        <li>The speaker button next to the pinyin plays the pronunciation so you can check it.</li>
        <li>
          If the word isn't in the dictionary, a warning asks you to check every field carefully, because
          Shuijiao had less to go on.
        </li>
      </ul>

      <h2 class="ink-heading">Decks and tags</h2>
      <p>
        Every card is in one deck. New cards go into My cards unless you choose another deck, and{' '}
        <Ui>New deck</Ui> makes one on the spot, for example "Lesson 4". Tags are optional labels separated by
        commas, such as <code>lesson-3, food</code>. A card can have several tags, and you can study the cards
        with one tag on their own.
      </p>

      <h2 class="ink-heading">Cards you already have</h2>
      <p>
        If you already have a card with the same characters, a note says so and links to it. If you save
        anyway, Shuijiao asks first: <Ui>Don't add</Ui> or <Ui>Add anyway</Ui>. A second card is studied
        separately from the first.
      </p>

      <h2 class="ink-heading">Adding words while you study</h2>
      <p>
        The word-by-word list under an answer has a + button next to each word you don't have as a card yet.
        Press it to add that word without leaving your session. A tick means you already have it.
      </p>
    </>
  );
}

function Studying() {
  return (
    <>
      <p>
        Shuijiao spaces out your reviews. Each time you remember a card, the gap before you see it again gets
        longer. When you forget one, it comes back soon.
      </p>

      <h2 class="ink-heading">A study session</h2>
      <ol class="help-steps">
        <li>
          On the <To path="/">Study page</To>, the big number is how many cards are waiting. Under it,{' '}
          <Ui>due</Ui> counts cards you've studied before that are ready again, and <Ui>new</Ui> counts cards
          you haven't studied yet. Press <Ui>Study now</Ui>.
        </li>
        <li>
          Read the front of the card and try to remember the answer. Then press <Ui>Show answer</Ui>, or the
          space bar.
        </li>
        <li>
          Say how well you remembered: <Ui>Again</Ui>, <Ui>Hard</Ui>, <Ui>Good</Ui>, or <Ui>Easy</Ui>. On a
          keyboard, press 1, 2, 3, or 4. Each button shows when you'll see the card next.
        </li>
        <li>
          Carry on until the session is complete. To stop early, press <Ui>End session</Ui>; the answers
          you've given are kept.
        </li>
      </ol>
      <Shot
        name="study-front"
        alt="The front of a flashcard showing the sentence 我們去銀行。, with a Show answer button below it."
        caption="The front of a card. Try to remember the answer before you turn it over."
      />
      <Shot
        name="study-back"
        alt="The answer side of a card: pinyin, meaning, its deck and tag, the word-by-word list, and the Again, Hard, Good, and Easy buttons."
        caption="The answer, with the four buttons that decide when the card comes back."
      />

      <h2 class="ink-heading">Which button to press</h2>
      <ul>
        <li>
          <Ui>Again</Ui>: you didn't remember it. You'll see it again soon.
        </li>
        <li>
          <Ui>Hard</Ui>: you got it, but only just.
        </li>
        <li>
          <Ui>Good</Ui>: you remembered it. This is the usual answer.
        </li>
        <li>
          <Ui>Easy</Ui>: you knew it straight away. The next gap is longer.
        </li>
      </ul>
      <p>Be honest with yourself. Pressing Good on a card you'd forgotten means it comes back too late.</p>

      <h2 class="ink-heading">On the back of the card</h2>
      <ul>
        <li>The speaker button plays the pronunciation. On a keyboard, R plays it again.</li>
        <li>
          <Ui>Word by word</Ui> lists each word of a sentence, or each character of a word, with its pinyin
          and meaning.
        </li>
        <li>
          <Ui>Stroke order</Ui> shows how each character is written. Open it, then use <Ui>Replay</Ui>,{' '}
          <Ui>Next stroke</Ui>, or <Ui>Show all</Ui>, and choose <Ui>Slow</Ui>, <Ui>Normal</Ui>, or{' '}
          <Ui>Fast</Ui>.
        </li>
        <li>
          To write a character yourself, choose <Ui>Practice</Ui> in the stroke order section, then draw each
          stroke in the box with a mouse, a finger, or a pencil. A stroke that's right stays; one that's wrong
          fades away, and after three misses it flashes as a hint. <Ui>Trace</Ui> shows a faint outline to
          draw over, and <Ui>From memory</Ui> hides it. <Ui>Small</Ui>, <Ui>Medium</Ui>, and <Ui>Large</Ui>{' '}
          change the size of the box. <Ui>Watch</Ui> goes back to the animation. Practice never rates the
          card.
        </li>
        <li>Your notes on the card appear under the answer.</li>
        <li>
          Under the answer are the card's deck and tags. Press one to see all the cards in that deck, or all
          the cards with that tag, on the Cards page. Your answers so far are already saved.
        </li>
        <li>
          <Ui>Edit card</Ui> (or E) fixes a mistake on the card without leaving the session.
        </li>
      </ul>
      <p>
        You can switch the word-by-word meanings, the stroke order, and <Ui>Auto-play audio</Ui> on or off in{' '}
        <To path="/settings">Settings</To>.
      </p>

      <h2 class="ink-heading">How many new cards you get</h2>
      <p>
        Shuijiao brings in up to 20 new cards a day, so a big import doesn't arrive all at once. Change the
        number under <Ui>New cards per day</Ui> in <To path="/settings">Settings</To>.
      </p>

      <h2 class="ink-heading">Studying one deck or tag</h2>
      <p>
        The <Ui>Decks</Ui> and <Ui>Tags</Ui> lists on the Study page show the counts for each deck and tag,
        with their own <Ui>Study</Ui> and <Ui>Flip through</Ui> buttons. The Decks list appears once you have
        more than one deck. Both lists fold up, and Shuijiao remembers which ones you've closed.
      </p>

      <h2 class="ink-heading">Study ahead</h2>
      <p>
        When nothing is due, the Study page says <Ui>All done for today</Ui> and offers <Ui>Study ahead</Ui>.
        Your cards come up before they're due, the ones due soonest first, and your answers count as usual.
      </p>

      <h2 class="ink-heading">Flip through</h2>
      <p>
        <Ui>Flip through</Ui> shows your cards one at a time without asking how well you remembered them, so
        it doesn't change when they come up next. It's useful for looking over a deck before a quiz.
      </p>
      <ul>
        <li>Choose a card type at the top to decide what's on the front.</li>
        <li>
          <Ui>Shuffle</Ui> mixes up the order.
        </li>
        <li>
          <Ui>Previous</Ui> and <Ui>Next</Ui>, or the arrow keys, move between cards.
        </li>
        <li>
          <Ui>Show answer</Ui>, or the space bar, turns the card over.
        </li>
      </ul>
    </>
  );
}

function CourseCards() {
  return (
    <>
      <p>
        The <To path="/course">Course cards page</To> has the cards for our course, ready to add to your own.
        They're updated as the course goes on. When they change, a note on the Study page says what's new.
      </p>
      <ol class="help-steps">
        <li>
          Open <Ui>Course cards</Ui> from the top of the Study page.
        </li>
        <li>
          Open a deck to look through its cards. If you already have cards, each one is marked{' '}
          <Ui>New to you</Ui>, <Ui>You have it</Ui>, or <Ui>Yours is different</Ui>.
        </li>
        <li>
          Press <Ui>Import these cards</Ui>.
        </li>
        <li>
          Choose where the cards go: <Ui>The decks they were in</Ui>, or <Ui>All into "My cards"</Ui>.
        </li>
        <li>
          If some of them are cards you already have, choose what happens: <Ui>Keep old</Ui> keeps yours,{' '}
          <Ui>Keep new</Ui> uses the course's wording but keeps your study progress, and{' '}
          <Ui>Choose for each card</Ui> lets you decide one by one.
        </li>
        <li>
          Check the summary and press <Ui>Import</Ui>. Nothing changes until you do.
        </li>
      </ol>
      <Shot
        name="course-page"
        alt="The Course cards page: how many cards and decks there are, when they were last updated, and an opened deck with each card marked New to you or Yours is different."
        caption="Course cards, compared with yours. New ones are marked New to you."
      />
      <p>
        Changed your mind? Go to <To path="/settings">Settings</To>, and under{' '}
        <Ui>Storage in this browser</Ui> you can undo the import until you import something else.
      </p>
    </>
  );
}

function CardsAndDecks() {
  return (
    <>
      <h2 class="ink-heading">The Cards page</h2>
      <p>
        The <To path="/cards">Cards page</To> lists every card you have. The buttons along the top show one
        deck at a time, with the number of cards in each.
      </p>
      <ul>
        <li>The search box finds cards by their characters, pinyin, meaning, notes, or tags.</li>
        <li>
          The menus next to it show only words or only sentences, only one-character cards or longer ones, and
          sort the list by newest, oldest, or pinyin.
        </li>
        <li>
          The pencil button edits a card right there in the list. For auto-fill and the sound, choose{' '}
          <Ui>Open full editor</Ui>.
        </li>
        <li>
          The bin button deletes a card. An <Ui>Undo</Ui> button appears for 10 seconds afterwards.
        </li>
      </ul>

      <h2 class="ink-heading">Changing several cards at once</h2>
      <ol class="help-steps">
        <li>
          Press <Ui>Select</Ui>, then tick the cards. The box at the top of the bar selects every card on the
          page, and the button next to it selects every card in the list. Search first to pick only the cards
          that match.
        </li>
        <li>
          Use the bar that appears: <Ui>Make words</Ui> or <Ui>Make sentences</Ui>, <Ui>Add tag</Ui> or{' '}
          <Ui>Remove tag</Ui>, <Ui>Move to deck…</Ui> then <Ui>Move</Ui>, or <Ui>Delete</Ui>.
        </li>
        <li>
          Each change shows an <Ui>Undo</Ui> button for 10 seconds, in case you picked the wrong cards.
        </li>
      </ol>
      <Shot
        name="cards-select"
        alt="The Cards page with three cards ticked and the bar for changing them: type, tags, deck, and delete."
        caption="Three cards selected. The bar changes them all at once."
      />

      <h2 class="ink-heading">Decks</h2>
      <p>
        <Ui>Manage decks</Ui>, at the top of the Cards page, opens the <To path="/decks">Decks page</To>.
      </p>
      <ul>
        <li>
          To make a deck, type its name and press <Ui>Add deck</Ui>.
        </li>
        <li>The pencil button renames a deck.</li>
        <li>
          The bin button deletes a deck. If it has cards, Shuijiao asks whether to move them to another deck
          or delete them too. Moved cards keep their study progress.
        </li>
        <li>
          To delete several decks, tick them and press <Ui>Delete selected…</Ui>.
        </li>
        <li>You always keep at least one deck, so the last one can't be deleted.</li>
        <li>
          If two decks have the same name, a note offers <Ui>Merge into one</Ui>.
        </li>
      </ul>
    </>
  );
}

function CardTypes() {
  return (
    <>
      <p>
        A card type decides what's on the front of a card (what you're asked) and on the back (the answer).
        You start with <Ui>Characters → sound &amp; meaning</Ui>: you see the traditional characters and try
        to remember how they sound and what they mean.
      </p>
      <p>Shuijiao has three more built in:</p>
      <ul>
        <li>
          <Ui>Meaning → characters</Ui>
        </li>
        <li>
          <Ui>Listening → characters &amp; meaning</Ui>
        </li>
        <li>
          <Ui>Pinyin → characters &amp; meaning</Ui>
        </li>
      </ul>
      <p>
        Tick the ones you want on the <To path="/templates">Card types page</To>. Each type you switch on is
        studied separately for every card, so two types means twice as many reviews. At least one has to stay
        on.
      </p>
      <Shot
        name="card-types"
        alt="The Card types page: the four built-in types with checkboxes, one of them ticked."
        caption="The built-in card types. The ticked ones are studied."
      />

      <h2 class="ink-heading">Making your own</h2>
      <ol class="help-steps">
        <li>
          On the Card types page, go to <Ui>Make your own card type</Ui> and give it a name, such as "Hear it,
          write it".
        </li>
        <li>
          For each part of the card (traditional, simplified, pinyin, meaning, and audio), choose{' '}
          <Ui>Front (question)</Ui>, <Ui>Back (answer)</Ui>, or <Ui>Hidden</Ui>.
        </li>
        <li>
          Press <Ui>Create card type</Ui>, then tick it in the list to start studying it.
        </li>
      </ol>
      <p>
        You can also get to the Card types page from <Ui>Change card types</Ui> at the bottom of the Study
        page.
      </p>
    </>
  );
}

function Progress() {
  return (
    <>
      <p>
        The <Ui>Progress</Ui> section is at the bottom of the <To path="/">Study page</To>. It fills in once
        you've studied a few cards.
      </p>
      <Shot
        name="progress"
        alt="The Progress section: days in a row, longest streak, answers in the last 30 days, a calendar of study days, and bars for the cards coming up."
        caption="Progress after a few weeks of study."
      />
      <ul>
        <li>
          The three numbers at the top are your current streak, your longest streak, and how many answers
          you've given in the last 30 days.
        </li>
        <li>
          <Ui>Study days</Ui> is a calendar of the last 17 weeks. Each square is a day, shaded by how many
          answers you gave.
        </li>
        <li>
          <Ui>Coming up</Ui> shows how many cards are due on each of the next 7 days, so you can plan around a
          busy week.
        </li>
        <li>
          <Ui>Remembered in the last 30 days</Ui> shows, for each deck, how often you answered Good or Easy.
        </li>
      </ul>

      <h2 class="ink-heading">Cards you keep forgetting</h2>
      <p>
        This list shows cards you forgot after you'd already learned them. A note or an example sentence on
        the card can help it stick: press <Ui>Edit</Ui> to add one. Once you remember a card 3 times in a row
        at its regular reviews, it leaves the list.
      </p>
    </>
  );
}

function Listen() {
  return (
    <>
      <p>
        The <To path="/listen">Listen page</To> plays the audio for Chinese Link Level 1: the textbook and the
        Student Activities Manual. The audio comes from Pearson's site, so you need an internet connection.
        Nothing is loaded from Pearson until you press play.
      </p>
      <ol class="help-steps">
        <li>
          Choose a <Ui>Lesson</Ui>, or type in <Ui>Search every lesson</Ui>, for example "lesson 3
          vocabulary".
        </li>
        <li>Press a track to play it. Press it again to pause.</li>
        <li>Use the player that appears at the bottom of the page.</li>
      </ol>
      <Shot
        name="listen-player"
        alt="The Listen page with a lesson's tracks and the player at the bottom: a position slider, back and ahead 5 seconds, play, previous and next track, speed, and repeat."
        caption="The player. Slow a track down, or go back 5 seconds to hear a line again."
      />
      <ul>
        <li>
          The 5s buttons go back or ahead 5 seconds. On a keyboard, use the left and right arrow keys, and the
          space bar to play or pause.
        </li>
        <li>
          <Ui>Speed</Ui> goes from 0.5× to 1.5×. Shuijiao remembers the speed you chose.
        </li>
        <li>
          <Ui>Repeat</Ui> plays the track again each time it ends.
        </li>
        <li>The buttons at each end of the row skip to the previous or next track.</li>
        <li>You can drag the slider to any point in the track.</li>
      </ul>
      <p>Each lesson's Textbook and Student Activities Manual sections fold up, and stay as you left them.</p>

      <h2 class="ink-heading">Tracks with a problem</h2>
      <p>
        Pearson's list has a few mistakes, such as a file that isn't on their server, or a track that points
        to another lesson's recording. Those tracks are marked, and a note at the top of their section
        explains what's wrong. Pearson's own site has the same problems, so there's nothing to fix on your
        device.
      </p>
    </>
  );
}

function BackupAndShare() {
  return (
    <>
      <p>
        These two are easy to mix up. A backup is a copy of everything, for you. Sharing makes a file of some
        of your cards for someone else, without your notes or progress.
      </p>

      <h2 class="ink-heading">Download a backup</h2>
      <ol class="help-steps">
        <li>
          Go to <To path="/settings">Settings</To> and find <Ui>Backup</Ui>.
        </li>
        <li>
          Press <Ui>Download backup</Ui>. The file has all your cards and notes, your study progress, and your
          settings.
        </li>
        <li>Keep it somewhere safe that isn't this device, such as a cloud drive or an email to yourself.</li>
      </ol>
      <Shot
        name="backup-panel"
        alt="The Backup section of Settings, with the Download backup, Import a backup, and Check a backup file buttons."
        caption="Backup, in Settings."
      />
      <p>
        Once you have 10 or more cards, the Study page reminds you when it's been a while since your last
        backup.
      </p>

      <h2 class="ink-heading">Move your cards to another device</h2>
      <ol class="help-steps">
        <li>On the old device, download a backup.</li>
        <li>
          On the new device, open Shuijiao, go to Settings, press <Ui>Import a backup…</Ui>, and choose the
          file.
        </li>
        <li>
          Choose which decks the cards go into, decide what happens to cards that are already there, and press{' '}
          <Ui>Import</Ui>.
        </li>
      </ol>
      <p>
        If a card was studied on both devices, the more recent progress is kept. <Ui>Check a backup file…</Ui>{' '}
        makes sure a file can be imported, without importing it.
      </p>

      <h2 class="ink-heading">Share cards</h2>
      <ol class="help-steps">
        <li>
          In Settings, under <Ui>Share cards</Ui>, tick the decks, the tags, or both. A card is included if
          it's in any deck or has any tag you picked.
        </li>
        <li>
          Press <Ui>Download shared cards</Ui> and send the file to a classmate, a friend, or your teacher.
        </li>
        <li>
          They open their own Settings and press <Ui>Import shared cards…</Ui>. Cards they already have aren't
          added twice.
        </li>
      </ol>
      <Shot
        name="share-panel"
        alt="The Share cards section of Settings, with one deck ticked and the Download shared cards button."
        caption="Share cards, with one deck picked."
      />
      <p>
        A shared file holds only the cards (characters, pinyin, meaning, and tags) and the names of their
        decks.
      </p>

      <h2 class="ink-heading">Undo an import</h2>
      <p>
        Before every import, Shuijiao keeps a copy of how things were. In Settings, under{' '}
        <Ui>Storage in this browser</Ui>, <Ui>Undo the last import…</Ui> puts it back, until your next import.
      </p>

      <h2 class="ink-heading">Keeping your cards safe</h2>
      <p>
        <Ui>Storage in this browser</Ui> also shows how many cards you have and how much space they use. If it
        says your cards may be cleared when space runs low, press <Ui>Protect my data from clean-up</Ui>. Some
        browsers say no; installing Shuijiao as an app usually helps.
      </p>
    </>
  );
}

function SettingsAndHelp() {
  return (
    <>
      <h2 class="ink-heading">Appearance</h2>
      <ul>
        <li>
          <Ui>Site style</Ui>: <Ui>Classic</Ui>, or <Ui>墨 Ink</Ui>, a look with serif type and ink and paper
          colours.
        </li>
        <li>
          <Ui>Mode</Ui>: <Ui>Light</Ui>, <Ui>Dark</Ui>, or <Ui>System</Ui> to match your device. On a computer
          or tablet, the button at the top right of every page switches between them too.
        </li>
        <li>
          <Ui>Theme</Ui> and <Ui>Dark variant</Ui>: colour themes for the Classic style.
        </li>
        <li>
          <Ui>Character style</Ui>: <Ui>Sans</Ui>, <Ui>Serif (Song)</Ui>, or <Ui>Handwriting (Kai)</Ui>.
        </li>
        <li>
          <Ui>Colour pinyin by tone</Ui> gives each tone its own colour.
        </li>
        <li>
          <Ui>Show simplified in lists</Ui> adds the simplified characters next to the traditional ones.
        </li>
      </ul>
      <Shot
        name="settings-appearance"
        alt="The Appearance section of Settings: site style, mode, character style, and the pinyin and simplified switches."
        caption="Appearance, in Settings."
      />

      <h2 class="ink-heading">Pronunciation</h2>
      <p>
        Shuijiao uses your device's own speech voices. Choose one under <Ui>Voice</Ui> and set its{' '}
        <Ui>Speed</Ui>. Premium voices sound much better, if your device has them. If it has no Chinese voice,
        this section tells you so.
      </p>

      <h2 class="ink-heading">Study</h2>
      <ul>
        <li>
          <Ui>New cards per day</Ui>: how many cards you haven't studied yet can come up each day.
        </li>
        <li>
          <Ui>Auto-play audio</Ui> plays the sound when the answer is shown.
        </li>
        <li>
          <Ui>Word-by-word meanings</Ui> and <Ui>Stroke order</Ui> turn those parts of the answer on or off.
        </li>
        <li>
          <Ui>Choose which card types you study</Ui> opens the Card types page.
        </li>
      </ul>

      <h2 class="ink-heading">Other places to look</h2>
      <ul>
        <li>
          The <To path="/resources">Resources page</To> has course audio and useful sites. Under{' '}
          <Ui>My links</Ui> you can save your own.
        </li>
        <li>
          <To path="/about">About &amp; what's new</To>, at the bottom of every page, covers privacy, credits,
          and what changed in each version. Shuijiao updates itself and tells you when a new version is ready.
          If you think you've missed one, <Ui>Check for updates</Ui> there looks straight away.
        </li>
        <li>
          Something not working, or have an idea? Use <Ui>Report an issue or suggest a feature</Ui> at the
          bottom of the Study page or on the About page.
        </li>
      </ul>
    </>
  );
}

export const TOPICS: readonly Topic[] = [
  {
    slug: 'getting-started',
    title: 'Getting started',
    summary: 'What Shuijiao is, where your cards are kept, and how to install it as an app.',
    Body: GettingStarted,
  },
  {
    slug: 'adding-cards',
    title: 'Adding cards',
    summary: 'Type a word or sentence, let Shuijiao fill in the rest, then check it.',
    Body: AddingCards,
  },
  {
    slug: 'studying',
    title: 'Studying',
    summary: 'Study the cards that are due, say how well you remembered, and flip through a deck.',
    Body: Studying,
  },
  {
    slug: 'course-cards',
    title: 'Course cards',
    summary: 'Add the cards for our course in one go, and pick up new ones later.',
    Body: CourseCards,
  },
  {
    slug: 'cards-and-decks',
    title: 'Your cards and decks',
    summary: 'Find, edit, tag, move, and delete cards, and organise your decks.',
    Body: CardsAndDecks,
  },
  {
    slug: 'card-types',
    title: 'Card types',
    summary: "Choose what's on the front and back of your cards, or make your own type.",
    Body: CardTypes,
  },
  {
    slug: 'progress',
    title: 'Your progress',
    summary: "Your streak, the days you studied, what's coming up, and the cards you keep forgetting.",
    Body: Progress,
  },
  {
    slug: 'listen',
    title: 'Listen',
    summary: 'Play the textbook audio, slow it down, and repeat a line.',
    Body: Listen,
  },
  {
    slug: 'backup-and-share',
    title: 'Backups, moving devices, and sharing',
    summary: 'Keep a copy of your cards, move them to a new device, and share cards with classmates.',
    Body: BackupAndShare,
  },
  {
    slug: 'settings-and-help',
    title: 'Settings and help',
    summary: 'Change how Shuijiao looks and sounds, and find more help.',
    Body: SettingsAndHelp,
  },
];
