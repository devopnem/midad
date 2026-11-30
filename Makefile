PKGNAME := midad
VERSION := 0.5.0
REVISION := 1
PYTHON := python3
PREFIX ?= $(HOME)/.local
STAGE := build/xbps-stage
REPO := build/xbps

.PHONY: test wheel install-user uninstall-user xbps install-xbps clean

test:
	$(PYTHON) -m unittest discover -s tests -v

wheel:
	rm -rf dist
	$(PYTHON) -m build --wheel --no-isolation

install-user: wheel
	$(PYTHON) -m installer --prefix="$(PREFIX)" dist/$(PKGNAME)-*.whl
	install -Dm644 data/io.github.devopnem.Midad.desktop "$(PREFIX)/share/applications/io.github.devopnem.Midad.desktop"
	install -Dm644 data/io.github.devopnem.Midad.svg "$(PREFIX)/share/icons/hicolor/scalable/apps/io.github.devopnem.Midad.svg"
	install -Dm644 data/io.github.devopnem.Midad.metainfo.xml "$(PREFIX)/share/metainfo/io.github.devopnem.Midad.metainfo.xml"
	install -Dm644 data/midad.1 "$(PREFIX)/share/man/man1/midad.1"
	@update-desktop-database "$(PREFIX)/share/applications" 2>/dev/null || true
	@gtk-update-icon-cache -q -t "$(PREFIX)/share/icons/hicolor" 2>/dev/null || true
	@echo "Installed Midad natively to $(PREFIX) (make sure $(PREFIX)/bin is in PATH)."

uninstall-user:
	rm -f "$(PREFIX)/bin/midad"
	rm -rf "$(PREFIX)"/lib/python*/site-packages/midad "$(PREFIX)"/lib/python*/site-packages/midad-*.dist-info
	rm -f "$(PREFIX)/share/applications/io.github.devopnem.Midad.desktop"
	rm -f "$(PREFIX)/share/icons/hicolor/scalable/apps/io.github.devopnem.Midad.svg"
	rm -f "$(PREFIX)/share/metainfo/io.github.devopnem.Midad.metainfo.xml"
	rm -f "$(PREFIX)/share/man/man1/midad.1"
	@update-desktop-database "$(PREFIX)/share/applications" 2>/dev/null || true
	@gtk-update-icon-cache -q -t "$(PREFIX)/share/icons/hicolor" 2>/dev/null || true

xbps: wheel
	rm -rf "$(STAGE)" "$(REPO)"
	mkdir -p "$(STAGE)" "$(REPO)"
	$(PYTHON) -m installer --destdir="$(STAGE)" --prefix=/usr dist/$(PKGNAME)-*.whl
	install -Dm644 data/io.github.devopnem.Midad.desktop "$(STAGE)/usr/share/applications/io.github.devopnem.Midad.desktop"
	install -Dm644 data/io.github.devopnem.Midad.svg "$(STAGE)/usr/share/icons/hicolor/scalable/apps/io.github.devopnem.Midad.svg"
	install -Dm644 data/io.github.devopnem.Midad.metainfo.xml "$(STAGE)/usr/share/metainfo/io.github.devopnem.Midad.metainfo.xml"
	install -Dm644 data/midad.1 "$(STAGE)/usr/share/man/man1/midad.1"
	cd "$(REPO)" && xbps-create \
		-A noarch \
		-n "$(PKGNAME)-$(VERSION)_$(REVISION)" \
		-s "Lightweight native GTK4/Libadwaita WYSIWYG Markdown editor" \
		-l "GPL-3.0-or-later" \
		-H "https://github.com/devopnem/midad" \
		-m "devopnem <devopnem@users.noreply.github.com>" \
		-D "python3-gobject>=0 gtk4>=0 libadwaita>=0 libwebkitgtk60>=0" \
		"$(CURDIR)/$(STAGE)"
	xbps-rindex -a "$(REPO)"/*.xbps
	@echo "Built native XBPS package in $(REPO)/"

install-xbps: xbps
	sudo xbps-install -f --repository="$(REPO)" $(PKGNAME)
	@sudo gtk-update-icon-cache -f -t /usr/share/icons/hicolor 2>/dev/null || true
	@sudo update-desktop-database /usr/share/applications 2>/dev/null || true

clean:
	rm -rf build dist src/*.egg-info
