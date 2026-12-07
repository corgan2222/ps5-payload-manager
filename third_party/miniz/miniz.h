/* Only the inflate part (tinfl) of miniz 3.1.2 is vendored here:
 * https://github.com/richgel999/miniz/tree/3.1.2 (MIT, see LICENSE).
 * miniz_tinfl.c, miniz_tinfl.h and miniz_common.h are unmodified copies;
 * this header and miniz_export.h replace the full miniz.h and the header
 * that miniz's CMake build would generate. */
#pragma once
#include "miniz_common.h"
#include "miniz_tinfl.h"
