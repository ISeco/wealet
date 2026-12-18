import { describe, expect, it } from 'vitest'
import { pageTitles } from './navConfig'

describe('pageTitles', () => {
  it('titula la página de fondos archivados', () => {
    expect(pageTitles['/fondos/archivados']).toEqual({ crumb: 'Fondos', title: 'Archivados' })
  })
})
