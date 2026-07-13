#pragma once
#include "afxcmn.h"


// CShuntDlg dialog

class CShuntDlg : public CDialog
{
	DECLARE_DYNAMIC(CShuntDlg)

public:
	CShuntDlg(int nDevice, int nPoint, CWnd* pParent = NULL);   // standard constructor
	virtual ~CShuntDlg();

// Dialog Data
	enum { IDD = IDD_SHUNT };

protected:
	virtual void DoDataExchange(CDataExchange* pDX);    // DDX/DDV support

	DECLARE_MESSAGE_MAP()
public:
	int m_nDevice;
	CSpinButtonCtrl m_spnDevice;
	int GetDevice(void) { return m_nDevice; }
	int m_nPoint;
	CSpinButtonCtrl m_spnPoint;
	int GetPoint(void) { return m_nPoint; }
	int GetShunt(void) { return (m_bShuntSuprv<<1) | m_bShuntAlarm; }
	virtual BOOL OnInitDialog();
	afx_msg void OnBnClickedSet();
	afx_msg void OnBnClickedClear();
	BOOL m_bShuntAlarm;
	BOOL m_bShuntSuprv;
};
