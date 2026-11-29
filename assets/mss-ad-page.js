/* ==========================================================================
   MacBook screen service ads page: scoped interactive behaviours
   Copied from the ICO-11 collection page script (theme PRs #150 and #153).
   Handles: mobile docked CTA bar, Trustindex fallback and FAQ accordions.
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

  function initTrustindexFallback() {
    var tiSlot = document.getElementById("trustindex-reviews-slot");
    var tiFallback = document.getElementById("trustindex-fallback");
    if (!tiSlot || !tiFallback || tiSlot.dataset.mssBound === "true") return;
    tiSlot.dataset.mssBound = "true";

    var tiTimedOut = false;
    function syncReviewsSlot() {
      var mounted = !!tiSlot.querySelector(".ti-widget");
      tiSlot.classList.toggle("is-empty", tiTimedOut && !mounted);
      tiFallback.hidden = mounted || !tiTimedOut;
    }

    window.setTimeout(function () {
      tiTimedOut = true;
      syncReviewsSlot();
    }, 4000);

    if ("MutationObserver" in window) {
      new MutationObserver(syncReviewsSlot).observe(tiSlot, { childList: true, subtree: true });
    }
  }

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
    initTrustindexFallback();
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
