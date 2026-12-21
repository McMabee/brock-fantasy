const form = document.querySelector('form');
const toggle = document.querySelector('#varsity-toggle');
const role = document.querySelector('select[name="varsityRole"]');
const programs = document.querySelector('select[name="varsityPrograms"]');
function updateParticipation(event) {
  if (!toggle || !role || !programs) return;
  if (event?.target === toggle) role.value = toggle.checked ? 'athlete' : 'none';
  const varsity = role.value !== 'none';
  toggle.checked = varsity;
  role.closest('label').hidden = !varsity;
  programs.closest('fieldset').hidden = !varsity;
  programs.disabled = !varsity;
  programs.required = varsity;
  programs.setCustomValidity(
    varsity && !programs.selectedOptions.length ? 'Select at least one Brock varsity program' : '',
  );
}
form?.addEventListener('change', updateParticipation);
updateParticipation();
