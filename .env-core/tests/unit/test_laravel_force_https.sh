#!/bin/bash

unit_source "project/docker/docker_create/docker_create_laravel.sh"

LARAVEL_SRC="$UNIT_TMP/laravel_src"
LARAVEL_PROVIDER="$LARAVEL_SRC/app/Providers/AppServiceProvider.php"
mkdir -p "$LARAVEL_SRC/app/Providers"

laravel_write_default_provider() {
	cat >"$LARAVEL_PROVIDER" <<'PHP'
<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        //
    }
}
PHP
}

laravel_write_default_provider
laravel_force_https "$LARAVEL_SRC"
assert_eq "0" "$?" "the stock AppServiceProvider is patched"

assert_eq "<?php

namespace App\Providers;

use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        if (str_starts_with((string) config('app.url'), 'https://')) {
            URL::forceScheme('https');
        }
    }
}" "$(cat "$LARAVEL_PROVIDER")" "only boot() gets forceScheme, register() is left alone"
assert_false "no temp file is left behind" test -e "${LARAVEL_PROVIDER}.tmp"

before=$(cat "$LARAVEL_PROVIDER")
laravel_force_https "$LARAVEL_SRC"
assert_eq "0" "$?" "a patched provider is accepted again"
assert_eq "$before" "$(cat "$LARAVEL_PROVIDER")" "a second run changes nothing"

# A provider the user already changed is not rewritten.
printf '%s\n' "<?php" "class AppServiceProvider {}" >"$LARAVEL_PROVIDER"
laravel_force_https "$LARAVEL_SRC" >/dev/null 2>&1
assert_eq "1" "$?" "an unknown layout is an error"
assert_eq "<?php
class AppServiceProvider {}" "$(cat "$LARAVEL_PROVIDER")" "an unknown layout is left untouched"
assert_false "no temp file after an error" test -e "${LARAVEL_PROVIDER}.tmp"
