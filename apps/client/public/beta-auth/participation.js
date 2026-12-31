const form = document.querySelector('form');
const toggle = document.querySelector('#varsity-toggle');
const role = document.querySelector('select[name="varsityRole"]');
const programs = [...document.querySelectorAll('input[name="varsityPrograms"]')];
function updateParticipation(event) {
  if (!toggle || !role || !programs.length) return;
  if (event?.target === toggle) role.value = toggle.checked ? 'athlete' : 'none';
  const varsity = role.value !== 'none';
  toggle.checked = varsity;
  role.closest('label').hidden = !varsity;
  programs[0].closest('fieldset').hidden = !varsity;
  for (const program of programs) {
    program.disabled = !varsity;
    if (!varsity) program.checked = false;
  }
  programs[0].setCustomValidity(
    varsity && !programs.some((program) => program.checked)
      ? 'Select at least one Brock varsity program'
      : '',
  );
}
form?.addEventListener('change', updateParticipation);
updateParticipation();
