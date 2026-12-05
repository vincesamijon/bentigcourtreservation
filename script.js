document.addEventListener('DOMContentLoaded', () => {
  const navToggle = document.querySelector('.nav-toggle');
  const navLinks = document.querySelector('.nav-links');
  navToggle?.addEventListener('click', () => {
    const open = navLinks.classList.toggle('open');
    navToggle.setAttribute('aria-expanded', String(open));
  });
  const year = document.querySelector('#year');
  if (year) year.textContent = new Date().getFullYear();

  const homeLink = document.querySelector('.nav-links a[href="#top"]');
  const courtLink = document.querySelector('.nav-links a[href="#court"]');
  if (homeLink && courtLink) {
    const updateSectionNav = () => {
      const courtIsActive = window.location.hash === '#court';
      homeLink.classList.toggle('active', !courtIsActive);
      courtLink.classList.toggle('active', courtIsActive);
    };
    updateSectionNav();
    window.addEventListener('hashchange', updateSectionNav);
  }

  const profileButton = document.querySelector('#developerProfileButton');
  const profile = document.querySelector('.developer-credit');
  const profileModal = document.querySelector('#developerModal');
  const closeProfileModal = document.querySelector('#closeDeveloperModal');
  if (profileButton && profile && profileModal && closeProfileModal) {
    const closeModal = () => {
      profileModal.classList.remove('open');
      profileModal.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('modal-open');
      profileButton.focus();
    };
    profileButton.addEventListener('click', () => {
      profileModal.classList.add('open');
      profileModal.setAttribute('aria-hidden', 'false');
      document.body.classList.add('modal-open');
      closeProfileModal.focus();
    });
    closeProfileModal.addEventListener('click', closeModal);
    profileModal.addEventListener('click', event => {
      if (event.target.matches('[data-close-developer-modal]')) closeModal();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && profileModal.classList.contains('open')) closeModal();
    });

    if ('IntersectionObserver' in window) {
      const profileObserver = new IntersectionObserver(([entry]) => {
        profileButton.classList.toggle('is-pulsing', entry.isIntersecting);
      }, { threshold:0.6 });
      profileObserver.observe(profile);
    }
  }
});