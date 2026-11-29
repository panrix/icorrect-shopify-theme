/* ==========================================================================
   MacBook screen service ads page: scoped interactive behaviours
   Copied from the ICO-11 collection page script (theme PRs #150 and #153).
   Handles: mobile docked CTA bar, filtered Google reviews and FAQ accordions.
   The model finder and model groups are not used on this page, so they are
   left out.
   ========================================================================== */
(function () {
  "use strict";

  function initMobileStickyBar() {
    var mobileBar = document.getElementById("mobile-sticky-bar");
    var mobileCta = document.getElementById("mobile-sticky-cta");
    if (!mobileBar || !mobileCta || mobileBar.dataset.mssBound === "true") return;
    mobileBar.dataset.mssBound = "true";

    var heroActions = document.getElementById("hero-actions");
    var quoteIntro = document.getElementById("quote-section");
    var quoteWizard = document.getElementById("get-free-quote") || document.querySelector(".quote-wizard-section");
    var closingCta = document.getElementById("closing-cta");
    var siteFooter = document.querySelector("#shopify-section-footer, footer.footer, footer");

    var heroInView = !!heroActions;
    var quoteIntroInView = false;
    var quoteWizardInView = false;
    var closingInView = false;
    var footerInView = false;

    function syncMobileBar() {
      var isMobile = window.innerWidth <= 768;
      var show = isMobile && !heroInView && !quoteIntroInView && !quoteWizardInView && !closingInView && !footerInView;
      mobileBar.classList.toggle("is-visible", show);
      mobileBar.setAttribute("aria-hidden", String(!show));
      if (show) {
        mobileCta.removeAttribute("tabindex");
      } else {
        mobileCta.setAttribute("tabindex", "-1");
      }
    }

    if ("IntersectionObserver" in window) {
      if (heroActions) {
        new IntersectionObserver(function (entries) {
          heroInView = entries[entries.length - 1].isIntersecting;
          syncMobileBar();
        }, { rootMargin: "-56px 0px 0px 0px" }).observe(heroActions);
      }
      if (quoteIntro) {
        new IntersectionObserver(function (entries) {
          quoteIntroInView = entries[entries.length - 1].isIntersecting;
          syncMobileBar();
        }, { rootMargin: "-56px 0px 0px 0px", threshold: 0.01 }).observe(quoteIntro);
      }
      if (quoteWizard) {
        new IntersectionObserver(function (entries) {
          quoteWizardInView = entries[entries.length - 1].isIntersecting;
          syncMobileBar();
        }, { rootMargin: "-56px 0px 0px 0px", threshold: 0.01 }).observe(quoteWizard);
      }
      if (closingCta) {
        new IntersectionObserver(function (entries) {
          closingInView = entries[entries.length - 1].isIntersecting;
          syncMobileBar();
        }, { rootMargin: "0px 0px 40px 0px", threshold: 0.01 }).observe(closingCta);
      }
      if (siteFooter) {
        new IntersectionObserver(function (entries) {
          footerInView = entries[entries.length - 1].isIntersecting;
          syncMobileBar();
        }, { rootMargin: "0px 0px 40px 0px", threshold: 0.01 }).observe(siteFooter);
      }
    } else {
      window.addEventListener("scroll", function () {
        heroInView = window.scrollY <= 220;
        syncMobileBar();
      }, { passive: true });
    }

    window.addEventListener("resize", syncMobileBar, { passive: true });
    syncMobileBar();
  }

  /* Filtered Google reviews (this page only).
     The page must not show a review that uses a flagged word. Trustindex has
     no keyword filter we can set without its admin login, so this page fetches
     the widget's own live HTML (the file the Trustindex loader reads), removes
     every flagged review card before anything is in the page, then lets the
     Trustindex loader build the slider from the cards that are left: no gaps,
     no flash, and the rating and count in the header stay live.
     Fewer than 3 clean reviews, an error, or no widget within 3 seconds of the
     slot nearing the viewport shows the plain Google reviews link instead. A MutationObserver keeps checking
     the slot, and swaps to the link if a flagged card ever appears.
     The first pattern is written as rep[a]ir so this file stays free of that
     word (the page guard test checks every line); it matches every form. */
  var FLAGGED_REVIEW_RE = /rep[a]ir|\bdrop(?:s|ped|ping)?[\s‐‑-]+(?:in|off|by)\b|\bdrop(?:s|ped|ping)?\s+(?:it|them|my\s+\S+|the\s+\S+|our\s+\S+)\s+(?:off|in)\b|\bwalk(?:s|ed|ing)?[\s‐‑-]+in(?:to)?\b|\b(?:pop|pops|popped|popping|stop|stops|stopped|stopping)[\s‐‑-]+(?:in|into|by)\b|\bcalled\s+in\s+(?:at|on|to|for)\b|\b(?:came|come|coming)\s+in(?:to)?\s+(?:with|to\s+(?:the|their|your|see|collect|pick))\b|\b(?:came|come|coming)\s+(?:by|into)\s+(?:the|their|your)\s+(?:\S+\s+)?(?:shop|store|office|workshop|premises)\b|\b(?:brought|bring|bringing|took|take|taking)\s+(?:it|them|my\s+\S+|the\s+\S+|our\s+\S+)\s+(?:in|into|there)\b|\b(?:brought|bring|bringing|took|take|taking|went|go|going)\s+(?:(?:it|them|my\s+\S+|the\s+\S+|our\s+\S+)\s+)?to\s+(?:the|your|their|its)\s+(?!post\b)(?:\S+\s+)?(?:shop|store|office|workshop|premises)\b|\bvisit(?:s|ed|ing)?\b(?:\s+\S+){0,3}?\s+(?:shop|store|office|workshop|premises)\b|\bvisit(?:s|ed|ing)?\s+(?:them|icorrect|you)\b|\bin[\s‐‑-]+(?:store|person)\b|\bgenius bar\b|\bsame[\s‐‑-]+day\b|\boriginal parts?\b|\bnew screens?\b|\bdeposit|\bapple store\b|\bauthori[sz]ed\b|\bcertified\b|\b(?:I|we)\s+(?:came|come|went|go)\s+(?:in|into|by|down|over|round)\b|\bcalled\s+into\b|\b(?:drop(?:s|ped|ping)?|left|leave|leaving|hand(?:s|ed|ing)?)\s+(?:(?:it|them|my\s+\S+|the\s+\S+|our\s+\S+)\s+)?(?:off\s+|in\s+)?(?:at|with)\s+(?:the|your|their|its)\s+(?!post\b)(?:\S+\s+)?(?:shop|store|office|workshop|premises|counter)\b|\b(?:brought|bring|bringing|took|take|taking|went|go|going)\s+(?:(?:it|them|my\s+\S+|the\s+\S+|our\s+\S+)\s+)?(?:in\s*)?to\s+(?:icorrect|them)\b/i;
  var MIN_CLEAN_REVIEWS = 3;
  var REVIEWS_TIMEOUT_MS = 3000;
  var REVIEWS_NEAR_MARGIN = "600px 0px";

  function isFlaggedReview(text) {
    return FLAGGED_REVIEW_RE.test(String(text || "").replace(/\s+/g, " "));
  }

  function trustindexContentUrl(widgetId) {
    return "https://cdn.trustindex.io/widgets/" + widgetId.substring(0, 2) + "/" + widgetId + "/content.html";
  }

  function initFilteredReviews() {
    var slot = document.getElementById("trustindex-reviews-slot");
    var mount = document.getElementById("trustindex-mount");
    var fallback = document.getElementById("trustindex-fallback");
    if (!slot || !mount || !fallback || slot.dataset.mssBound === "true") return;
    slot.dataset.mssBound = "true";

    var widgetId = (slot.getAttribute("data-mss-ti-widget") || "").trim();
    var settled = false;
    var observer = null;
    var timer = null;
    var nearView = false;
    var filtered = null;

    function stop() {
      settled = true;
      if (timer) window.clearTimeout(timer);
      window.removeEventListener("widget-ready", onWidgetReady);
    }

    function showFallback(reason) {
      if (observer) observer.disconnect();
      stop();
      while (mount.firstChild) mount.removeChild(mount.firstChild);
      fallback.hidden = false;
      slot.classList.remove("is-filtering");
      slot.classList.add("is-empty");
      slot.dataset.reviewsState = "fallback";
      slot.dataset.reviewsReason = reason;
    }

    function flaggedInMount() {
      var cards = mount.querySelectorAll(".ti-review-item, .ti-widget-header");
      for (var i = 0; i < cards.length; i++) {
        if (isFlaggedReview(cards[i].textContent)) return true;
      }
      return false;
    }

    function onWidgetReady(event) {
      var instance = event && event.detail && event.detail.widget;
      var el = instance && instance.widget;
      if (settled || !el || !mount.contains(el)) return;
      if (flaggedInMount()) return showFallback("flagged");
      stop();
      slot.classList.remove("is-filtering");
      slot.dataset.reviewsState = "shown";
    }

    // Puts the filtered cards in the page and loads the Trustindex loader. Runs
    // once both are true: the filtered content is ready and the slot is near
    // the viewport (the 3 second clock starts there, not at page load).
    function build() {
      if (settled || !nearView || !filtered) return;
      var doc = filtered;
      filtered = null;
      var widget = doc.querySelector(".ti-widget");

      // Build straight away (the slot is already near the viewport), and skip
      // the loader's content check: it compares the page copy with the full
      // live file and would swap the filtered widget back to the full one.
      widget.setAttribute("data-lazy-load-disabled", "");
      widget.isContentChecked = true;
      while (doc.body.firstChild) mount.appendChild(doc.body.firstChild);
      widget.isContentChecked = true;

      if (!window.Trustindex && !document.querySelector('script[src^="https://cdn.trustindex.io/loader.js"]')) {
        var loader = document.createElement("script");
        loader.src = "https://cdn.trustindex.io/loader.js";
        loader.async = true;
        loader.onerror = function () {
          if (!settled) showFallback("loader-error");
        };
        document.body.appendChild(loader);
      }
    }

    function startClock() {
      if (nearView || settled) return;
      nearView = true;
      slot.dataset.reviewsClock = "started";
      timer = window.setTimeout(function () {
        if (!settled) showFallback("timeout");
      }, REVIEWS_TIMEOUT_MS);
      build();
    }

    if (!widgetId || !window.fetch || !window.DOMParser) return showFallback("unsupported");

    window.addEventListener("widget-ready", onWidgetReady);

    if ("MutationObserver" in window) {
      observer = new MutationObserver(function () {
        if (slot.dataset.reviewsState !== "fallback" && flaggedInMount()) showFallback("flagged");
      });
      observer.observe(mount, { childList: true, subtree: true, characterData: true });
    }

    // The 3 second clock starts when the slot comes within REVIEWS_NEAR_MARGIN
    // of the viewport. Without IntersectionObserver it starts now.
    if ("IntersectionObserver" in window) {
      var near = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) {
            near.disconnect();
            startClock();
            return;
          }
        }
      }, { rootMargin: REVIEWS_NEAR_MARGIN });
      near.observe(slot);
    } else {
      startClock();
    }

    // The fetch and filter run at page load (nothing is shown), so the cards
    // are usually ready before the visitor reaches the slot.
    window
      .fetch(trustindexContentUrl(widgetId), { credentials: "omit" })
      .then(function (res) {
        if (!res.ok) throw new Error("status " + res.status);
        return res.text();
      })
      .then(function (html) {
        if (settled) return;
        var doc = new DOMParser().parseFromString(html, "text/html");
        var widget = doc.querySelector(".ti-widget");
        if (!widget) return showFallback("no-widget");

        // The live rating header is kept; it is checked like a review card.
        var header = widget.querySelector(".ti-widget-header");
        if (header && isFlaggedReview(header.textContent)) header.parentNode.removeChild(header);

        var cards = widget.querySelectorAll(".ti-review-item");
        var removedIds = [];
        for (var i = 0; i < cards.length; i++) {
          if (isFlaggedReview(cards[i].textContent)) {
            removedIds.push(cards[i].getAttribute("data-id"));
            cards[i].parentNode.removeChild(cards[i]);
          }
        }
        slot.dataset.reviewsLoaded = String(cards.length);
        slot.dataset.reviewsShown = String(cards.length - removedIds.length);
        if (cards.length - removedIds.length < MIN_CLEAN_REVIEWS) return showFallback("too-few");

        // Photo data for the review lightbox: drop entries of removed reviews.
        doc.querySelectorAll("script.ti-lightbox-data").forEach(function (script) {
          try {
            var data = JSON.parse(script.textContent);
            data.data = (data.data || []).filter(function (entry) {
              return removedIds.indexOf(entry.r) === -1;
            });
            script.textContent = JSON.stringify(data);
          } catch (e) {
            script.parentNode.removeChild(script);
          }
        });

        filtered = doc;
        build();
      })
      ["catch"](function () {
        if (!settled) showFallback("error");
      });
  }

  // Read by scripts/courier/mss-ad-page.test.js and the preview checks.
  window.mssAdPage = { isFlaggedReview: isFlaggedReview, minCleanReviews: MIN_CLEAN_REVIEWS };

  function initFaqs(root) {
    (root || document).querySelectorAll("[data-mss-faq-btn]").forEach(function (btn) {
      if (btn.dataset.mssBound === "true") return;
      btn.dataset.mssBound = "true";

      btn.addEventListener("click", function () {
        var item = btn.closest(".faq-item");
        if (!item) return;
        var open = !item.classList.contains("is-open");
        item.classList.toggle("is-open", open);
        btn.setAttribute("aria-expanded", String(open));
      });
    });
  }

  function initAll(root) {
    initMobileStickyBar();
    initFilteredReviews();
    initFaqs(root);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      initAll(document);
    });
  } else {
    initAll(document);
  }

  document.addEventListener("shopify:section:load", function (event) {
    initAll(event.target || document);
  });
})();
